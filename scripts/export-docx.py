#!/usr/bin/env python3
"""
把 SPEC/plan 下的 Markdown 文档导出成 Word（.docx）。

只处理我们实际用到的语法：标题、段落、引用、有序/无序列表、管道表格，
行内的 **粗体** 与 `代码` 会被去掉标记（Word 里用统一样式呈现）。

用法：python3 scripts/export-docx.py SPEC/plan/作品介绍.md SPEC/plan/作品介绍.docx
"""
import re
import sys

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor

FONT = 'Microsoft YaHei'


def clean(text: str) -> str:
    text = re.sub(r'`([^`]*)`', r'\1', text)
    return text.replace('**', '').strip()


def setup(document: Document) -> None:
    normal = document.styles['Normal']
    normal.font.name = FONT
    normal.font.size = Pt(10.5)
    rpr = normal.element.get_or_add_rPr()
    fonts = rpr.find(qn('w:rFonts'))
    if fonts is None:
        fonts = rpr.makeelement(qn('w:rFonts'), {})
        rpr.append(fonts)
    fonts.set(qn('w:eastAsia'), FONT)
    for level, size in ((1, 20), (2, 14), (3, 12)):
        style = document.styles[f'Heading {level}']
        style.font.name = FONT
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor(0x0F, 0x2A, 0x3A)
        style.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), FONT)


def is_separator(row: list[str]) -> bool:
    return all(set(cell) <= set('-: ') and cell for cell in row)


def convert(source: str, target: str) -> int:
    lines = open(source, encoding='utf-8').read().split('\n')
    document = Document()
    setup(document)
    index = 0
    paragraphs = 0
    while index < len(lines):
        line = lines[index].rstrip()
        stripped = line.strip()
        if not stripped or stripped == '---':
            index += 1
            continue
        if stripped.startswith('|'):
            block = []
            while index < len(lines) and lines[index].strip().startswith('|'):
                block.append(lines[index].strip())
                index += 1
            rows = [[clean(cell) for cell in row.strip('|').split('|')] for row in block]
            rows = [row for row in rows if not is_separator(row)]
            if rows:
                width = max(len(row) for row in rows)
                table = document.add_table(rows=len(rows), cols=width)
                table.style = 'Table Grid'
                for r, row in enumerate(rows):
                    for c in range(width):
                        cell = table.cell(r, c)
                        paragraph = cell.paragraphs[0]
                        run = paragraph.add_run(row[c] if c < len(row) else '')
                        run.font.size = Pt(9.5)
                        if r == 0:
                            run.bold = True
                paragraphs += 1
            continue
        if stripped.startswith('### '):
            document.add_heading(clean(stripped[4:]), level=3)
        elif stripped.startswith('## '):
            document.add_heading(clean(stripped[3:]), level=2)
        elif stripped.startswith('# '):
            document.add_heading(clean(stripped[2:]), level=1)
        elif stripped.startswith('> '):
            run = document.add_paragraph().add_run(clean(stripped[2:]))
            run.italic = True
            run.font.color.rgb = RGBColor(0x4A, 0x4A, 0x4A)
        elif stripped.startswith('- '):
            document.add_paragraph(clean(stripped[2:]), style='List Bullet')
        elif re.match(r'^\d+\.\s', stripped):
            document.add_paragraph(clean(re.sub(r'^\d+\.\s', '', stripped)), style='List Number')
        else:
            document.add_paragraph(clean(stripped))
        paragraphs += 1
        index += 1
    document.save(target)
    return paragraphs


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print('用法: python3 scripts/export-docx.py <输入.md> <输出.docx>')
        raise SystemExit(2)
    total = convert(sys.argv[1], sys.argv[2])
    print(f'导出完成: {sys.argv[2]}（{total} 段/表）')
