import { collectPaintCanvases, collectPaintVideos, unionCaptureRect } from './platform-capture-video.mjs';

const IGNORE = 'data-game-runtime-ignore';
const OMIT = new Set(['SCRIPT', 'STYLE', 'LINK', 'HEAD']);
const IMAGE_PROPERTIES = ['background-image', 'border-image-source', 'mask-image', '-webkit-mask-image'];
const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';
const RESOURCE_ATTRIBUTES = new Set(['src', 'srcset', 'srcdoc', 'poster', 'href', 'xlink:href', 'data', 'background']);

function messageOf(error) {
  return error?.message || String(error);
}

function visible(element, win) {
  const visibility = win.getComputedStyle(element).visibility;
  if (visibility === 'hidden' || visibility === 'collapse') return false;
  for (let node = element; node?.nodeType === 1; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    if (node.hasAttribute(IGNORE) || style.display === 'none' || Number(style.opacity) === 0) return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function copyStyle(style, target) {
  for (const property of style) target.style.setProperty(property, style.getPropertyValue(property), 'important');
  target.style.setProperty('animation', 'none', 'important');
  target.style.setProperty('transition', 'none', 'important');
}

/** Copy media before any promise is awaited; encoding and DOM composition use only these copies. */
function freezeMedia(canvas, roots, base, win, notes) {
  const media = [...new Set([...collectPaintCanvases(canvas, roots), ...collectPaintVideos(canvas, roots)])]
    .filter(node => visible(node, win));
  const frames = new Map([[canvas, base]]);
  for (const node of media) {
    try {
      const video = node.tagName === 'VIDEO';
      if (video && node.readyState < 2) throw new Error('no current frame');
      const copy = canvas.ownerDocument.createElement('canvas');
      copy.width = video ? node.videoWidth : node.width;
      copy.height = video ? node.videoHeight : node.height;
      if (!copy.width || !copy.height) throw new Error('empty bitmap');
      const context = copy.getContext('2d');
      if (!context) throw new Error('2D context unavailable');
      context.drawImage(node, 0, 0);
      const data = copy.toDataURL('image/png');
      if (!data.startsWith('data:image/')) throw new Error('empty bitmap');
      frames.set(node, data);
    } catch (error) {
      frames.set(node, null);
      notes.push(`${node.tagName.toLowerCase()} frame omitted: ${messageOf(error)}`);
    }
  }
  return { media, frames };
}

function resourceProperties(node, style, resources) {
  for (const property of IMAGE_PROPERTIES) {
    const value = style.getPropertyValue(property);
    if (value?.includes('url(')) resources.push({ node, property, value });
  }
}

/**
 * Keep the page's containing blocks and stacking contexts. Non-selected branches remain
 * invisible layout placeholders so removing a sibling cannot rearrange flex/grid content.
 * Canvas/video become images in their original slots, including the registered canvas.
 */
function clonePage(canvas, roots, frames, win, resources, notes) {
  const doc = canvas.ownerDocument;
  const targets = new Set([canvas, ...roots, ...frames.keys()]);
  const ancestors = new Set();
  let canvasImage = null;
  for (const target of targets) {
    for (let node = target.parentElement; node; node = node.parentElement) ancestors.add(node);
  }

  const clone = (source, selected = false, ignored = false) => {
    if (source.nodeType !== 1) return source.cloneNode(true);
    if (OMIT.has(source.tagName)) return null;
    ignored ||= source.hasAttribute(IGNORE);
    selected ||= targets.has(source);
    const paint = !ignored && (selected || ancestors.has(source));
    const isMedia = source.tagName === 'CANVAS' || source.tagName === 'VIDEO';
    const style = win.getComputedStyle(source);
    const hidden = style.display === 'none';
    const frame = frames.get(source);
    let target;
    if (isMedia && !hidden) {
      const isScene = source === canvas;
      target = isScene ? doc.createElementNS(SVG_NS, 'svg') : doc.createElement('img');
      for (const attribute of source.attributes) target.setAttribute(attribute.name, attribute.value);
      target.removeAttribute('src');
      target.removeAttribute('srcset');
      target.removeAttribute('poster');
      if (isScene) {
        // WebKit can skip HTML images inside foreignObject while rasterizing the rest of the HUD.
        target.setAttribute('viewBox', '0 0 1 1');
        target.setAttribute('preserveAspectRatio', 'none');
        canvasImage = doc.createElementNS(SVG_NS, 'image');
        canvasImage.setAttribute('width', '1');
        canvasImage.setAttribute('height', '1');
        canvasImage.setAttribute('preserveAspectRatio', 'none');
        if (frame) canvasImage.setAttributeNS(XLINK_NS, 'xlink:href', frame);
        target.append(canvasImage);
      } else {
        target.setAttribute('src', frame || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E');
      }
    } else {
      target = source.cloneNode(false);
    }
    for (const attribute of [...target.attributes]) {
      if (/^on/i.test(attribute.name) || (hidden && RESOURCE_ATTRIBUTES.has(attribute.name))) {
        target.removeAttribute(attribute.name);
      }
    }
    if (hidden) {
      // Preserve this position for sibling selectors without copying styles or children that cannot paint.
      target.removeAttribute('style');
      target.style.setProperty('display', 'none', 'important');
      return target;
    }
    copyStyle(style, target);
    if (!paint) target.style.setProperty('visibility', 'hidden', 'important');
    if (source.tagName === 'IFRAME') {
      if (paint) notes.push('iframe overlay omitted');
      target.removeAttribute('src');
      target.removeAttribute('srcdoc');
      target.style.setProperty('visibility', 'hidden', 'important');
      return target;
    }
    if (source.tagName === 'IMG') {
      target.removeAttribute('srcset');
      target.removeAttribute('loading');
      if (paint) resources.push({ node: target, attr: 'src', value: source.currentSrc || source.src });
      else target.removeAttribute('src');
    }
    if (source.tagName === 'INPUT') {
      target.setAttribute('value', source.value);
      source.checked ? target.setAttribute('checked', '') : target.removeAttribute('checked');
    }
    if (source.tagName === 'TEXTAREA') target.textContent = source.value;
    if (source.tagName === 'OPTION') source.selected ? target.setAttribute('selected', '') : target.removeAttribute('selected');
    if (paint) resourceProperties(target, style, resources);
    else for (const property of IMAGE_PROPERTIES) target.style.setProperty(property, 'none', 'important');
    if (!isMedia && source.tagName !== 'TEXTAREA') {
      for (const child of source.childNodes) {
        let copy = clone(child, selected, ignored);
        if (!copy) continue;
        if (child.nodeType === 3 && !selected) {
          const placeholder = doc.createElement('span');
          placeholder.style.setProperty('visibility', 'hidden', 'important');
          placeholder.append(copy);
          copy = placeholder;
        }
        // SVG image documents cannot restore DOM scroll offsets. Translate the scrolled
        // contents, not their container's background, border or clipping rectangle.
        if ((source.scrollLeft || source.scrollTop) && source !== doc.scrollingElement) {
          const holder = copy.nodeType === 1 ? copy : doc.createElement('span');
          if (holder !== copy) holder.append(copy);
          if (holder.style.getPropertyValue('position') !== 'fixed') {
            const transform = holder.style.getPropertyValue('transform');
            holder.style.setProperty('transform', `translate(${-source.scrollLeft}px, ${-source.scrollTop}px) ${transform === 'none' ? '' : transform}`, 'important');
            if (holder !== copy) holder.style.setProperty('display', 'inline-block', 'important');
          }
          target.append(holder);
        } else target.append(copy);
      }
    }
    return target;
  };

  return { clone: clone(doc.documentElement), canvasImage };
}

/** Returns one self-contained layer; no live DOM/media is read during async rasterization. */
export function snapshotScene(canvas, roots, base, win) {
  const notes = [];
  const { media, frames } = freezeMedia(canvas, roots, base, win, notes);
  if (!roots.length && !media.length) return null;
  const frameRect = unionCaptureRect(canvas.getBoundingClientRect(), [...roots, ...media]);
  const resources = [];
  const { clone, canvasImage } = clonePage(canvas, roots, frames, win, resources, notes);
  // A viewport wrapper preserves fixed positioning and percentage sizing even when the
  // output crop is smaller than the original page. Do not flatten transformed ancestors.
  const viewport = canvas.ownerDocument.createElement('div');
  viewport.style.cssText = `position:relative;width:${win.innerWidth}px;height:${win.innerHeight}px;overflow:visible`;
  viewport.append(clone);
  if (win.scrollX || win.scrollY) {
    clone.style.setProperty('transform', `translate(${-win.scrollX}px, ${-win.scrollY}px) ${clone.style.transform === 'none' ? '' : clone.style.transform}`, 'important');
  }
  let css = '';
  for (const sheet of canvas.ownerDocument.styleSheets) {
    try { css += [...sheet.cssRules].map(rule => rule.cssText).join('\n'); }
    catch { notes.push('cross-origin stylesheet unavailable'); }
  }
  return {
    clone: viewport, canvasImage, resources, notes, css, frameRect,
    width: frameRect.width, height: frameRect.height,
    left: -frameRect.left, top: -frameRect.top, scaleX: 1, scaleY: 1,
  };
}
