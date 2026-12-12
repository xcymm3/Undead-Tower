/** 第 2 次尝试起追加查询参数，绕开失败请求可能留下的缓存条目。 */
export function weaponAssetUrl(source: string, attempt: number, base: string) {
  const suffix = attempt <= 0 ? '' : `${source.includes('?') ? '&' : '?'}retry=${attempt}`;
  return new URL(`${source}${suffix}`, base).href;
}
