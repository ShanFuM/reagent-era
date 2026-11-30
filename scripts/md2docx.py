"""把 Markdown 生成为排版好的 Word 文档（.docx）。

为了能人工编辑后再转 PDF，这里刻意使用 Word 的**内置样式**
（标题 1/2/3、Quote、List Bullet），而不是手工加粗的普通段落——
这样 Word 的导航窗格能用，下游的 docx2pdf 也能按样式还原层级。

用法：
    python scripts/md2docx.py docs/作品说明.md submit/策划案/作品说明.docx
"""

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

FONT = "微软雅黑"
BODY_PT = 10.5
ACCENT = RGBColor(0x12, 0x32, 0x5C)
ACCENT_2 = RGBColor(0x1F, 0x4E, 0x79)


def set_style_font(style, name, size, bold=False, color=None):
    style.font.name = name
    style.font.size = Pt(size)
    style.font.bold = bold
    if color is not None:
        style.font.color.rgb = color
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = rpr.makeelement(qn("w:rFonts"), {})
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(attr), name)


def style_run(run, size=BODY_PT, bold=False, color=None):
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    if color is not None:
        run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = rpr.makeelement(qn("w:rFonts"), {})
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(attr), FONT)


def add_rich_text(paragraph, text, size=BODY_PT, color=None):
    """处理 **加粗** 与 <br>。"""
    for seg_index, segment in enumerate(text.split("<br>")):
        if seg_index > 0:
            br = paragraph.add_run()
            style_run(br, size=size)
            br.add_break()
        for chunk in re.split(r"(\*\*.+?\*\*)", segment):
            if not chunk:
                continue
            is_bold = chunk.startswith("**") and chunk.endswith("**")
            run = paragraph.add_run(chunk[2:-2] if is_bold else chunk)
            style_run(run, size=size, bold=is_bold, color=color)


def add_table(doc, rows):
    header, *body = rows
    table = doc.add_table(rows=1, cols=len(header))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, cell_text in enumerate(header):
        cell = table.rows[0].cells[i]
        cell.text = ""
        add_rich_text(cell.paragraphs[0], cell_text, size=9)
        for run in cell.paragraphs[0].runs:
            run.font.bold = True
    for row in body:
        cells = table.add_row().cells
        for i, cell_text in enumerate(row[: len(header)]):
            cells[i].text = ""
            add_rich_text(cells[i].paragraphs[0], cell_text, size=9)
    doc.add_paragraph()


def convert(src: Path, dst: Path):
    lines = src.read_text(encoding="utf-8").splitlines()

    doc = Document()

    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(2.4)
    section.bottom_margin = Cm(2.4)
    section.left_margin = Cm(2.6)
    section.right_margin = Cm(2.6)

    styles = doc.styles
    set_style_font(styles["Normal"], FONT, BODY_PT)
    styles["Normal"].paragraph_format.line_spacing = 1.5
    styles["Normal"].paragraph_format.space_after = Pt(4)

    set_style_font(styles["Title"], FONT, 20, bold=True, color=ACCENT)
    styles["Title"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styles["Title"].paragraph_format.space_after = Pt(10)

    set_style_font(styles["Heading 2"], FONT, 14, bold=True, color=ACCENT)
    styles["Heading 2"].paragraph_format.space_before = Pt(16)
    styles["Heading 2"].paragraph_format.space_after = Pt(6)

    set_style_font(styles["Heading 3"], FONT, 11.5, bold=True, color=ACCENT_2)
    styles["Heading 3"].paragraph_format.space_before = Pt(10)
    styles["Heading 3"].paragraph_format.space_after = Pt(4)

    set_style_font(styles["Quote"], FONT, 9.5)
    styles["Quote"].font.color.rgb = RGBColor(0x3B, 0x4A, 0x60)

    table_rows = []

    for raw in lines:
        line = raw.rstrip()

        if line.startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                continue
            table_rows.append(cells)
            continue
        if table_rows:
            add_table(doc, table_rows)
            table_rows = []

        if not line.strip():
            continue

        if re.fullmatch(r"-{3,}", line.strip()):
            continue

        m = re.match(r"^(#{1,3})\s+(.*)$", line)
        if m:
            level = len(m.group(1))
            text = re.sub(r"\*\*(.+?)\*\*", r"\1", m.group(2)).strip()
            if level == 1:
                doc.add_paragraph(text, style="Title")
            elif level == 2:
                doc.add_paragraph(text, style="Heading 2")
            else:
                doc.add_paragraph(text, style="Heading 3")
            continue

        if line.startswith("> "):
            p = doc.add_paragraph(style="Quote")
            add_rich_text(p, line[2:], size=9.5)
            continue

        m = re.match(r"^[-*]\s+(.*)$", line)
        if m:
            p = doc.add_paragraph(style="List Bullet")
            p.paragraph_format.space_after = Pt(2)
            add_rich_text(p, m.group(1))
            continue

        m = re.match(r"^(\d+)\.\s+(.*)$", line)
        if m:
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.75)
            p.paragraph_format.first_line_indent = Cm(-0.45)
            p.paragraph_format.space_after = Pt(2)
            add_rich_text(p, f"{m.group(1)}. {m.group(2)}")
            continue

        p = doc.add_paragraph()
        add_rich_text(p, line.strip())

    if table_rows:
        add_table(doc, table_rows)

    dst.parent.mkdir(parents=True, exist_ok=True)
    doc.save(dst)
    print(f"已生成 {dst}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        raise SystemExit(1)
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
