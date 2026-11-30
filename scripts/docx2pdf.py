"""把编辑过的 Word 文档（.docx）导出成 PDF。

路径：docx → HTML（按 Word 内置样式还原层级）→ Edge 无头打印 PDF。
不依赖 Word 本体（本机 Word 自动化会卡死），也不依赖 LibreOffice。

用法：
    python scripts/docx2pdf.py submit/策划案/作品说明.docx submit/策划案/作品说明.pdf

样式的对应关系（与 md2docx.py 生成的文档一致）：
    Title / Heading 1 → h1
    Heading 2         → h2
    Heading 3 / 4     → h3
    Quote             → blockquote
    List Bullet       → ul > li
    Table Grid        → table
    其它               → p
"""

import html
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

CSS = """
@page { size: A4; margin: 18mm 16mm; }
* { box-sizing: border-box; }
body {
  font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
  font-size: 10.5pt;
  line-height: 1.75;
  color: #1a1f2b;
  margin: 0;
}
h1 { font-size: 20pt; text-align: center; margin: 0 0 6pt; letter-spacing: 1px; }
h2 {
  font-size: 13.5pt; margin: 20pt 0 8pt; padding-bottom: 4pt;
  border-bottom: 1.5px solid #2a3d5c; color: #12325c; page-break-after: avoid;
}
h3 { font-size: 11.5pt; margin: 14pt 0 6pt; color: #1f4e79; page-break-after: avoid; }
p { margin: 5pt 0; }
ul, ol { margin: 5pt 0 5pt 18pt; padding: 0; }
li { margin: 2pt 0; }
strong { color: #0d2b52; }
table { width: 100%; border-collapse: collapse; margin: 8pt 0; font-size: 9pt; page-break-inside: avoid; }
th, td { border: 1px solid #c3ccdb; padding: 5pt 7pt; text-align: left; vertical-align: top; }
th { background: #eef2f8; font-weight: 600; }
blockquote {
  margin: 8pt 0; padding: 6pt 10pt; border-left: 3px solid #8ea9c9;
  background: #f6f8fb; color: #3b4a60; font-size: 9.5pt;
}
"""


def para_inner(paragraph: Paragraph) -> str:
    parts: list[str] = []
    for run in paragraph.runs:
        text = html.escape(run.text).replace("\n", "<br />")
        if not text:
            continue
        if run.bold:
            text = f"<strong>{text}</strong>"
        if run.italic:
            text = f"<em>{text}</em>"
        parts.append(text)
    return "".join(parts)


def wrap_block(style: str, inner: str) -> str:
    if style.startswith("Title") or style.startswith("Heading 1"):
        return f"<h1>{inner}</h1>"
    if style.startswith("Heading 2"):
        return f"<h2>{inner}</h2>"
    if style.startswith("Heading 3") or style.startswith("Heading 4"):
        return f"<h3>{inner}</h3>"
    if style.startswith("Quote"):
        return f"<blockquote>{inner}</blockquote>"
    return f"<p>{inner}</p>"


def table_html(table: Table) -> str:
    rows = []
    for row in table.rows:
        cells = []
        for cell in row.cells:
            text = "<br />".join(
                html.escape(p.text) for p in cell.paragraphs if p.text.strip()
            )
            cells.append(f"<td>{text}</td>")
        rows.append("<tr>" + "".join(cells) + "</tr>")
    if not rows:
        return ""
    head = rows[0].replace("<td>", "<th>").replace("</td>", "</th>")
    return "<table><thead>" + head + "</thead><tbody>" + "".join(rows[1:]) + "</tbody></table>"


def iter_block_items(doc: Document):
    body = doc.element.body
    for child in body.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, doc)
        elif child.tag == qn("w:tbl"):
            yield Table(child, doc)


def to_html(doc: Document) -> str:
    """按 Word 样式还原成 HTML。连续的 List Bullet 合并成一个 <ul>。"""
    parts: list[str] = []
    in_ul = False

    def close_ul() -> None:
        nonlocal in_ul
        if in_ul:
            parts.append("</ul>")
            in_ul = False

    for block in iter_block_items(doc):
        if isinstance(block, Table):
            close_ul()
            parts.append(table_html(block))
            continue

        style = (block.style.name if block.style is not None else "") or ""
        inner = para_inner(block)
        if not inner.strip():
            continue

        if style.startswith("List Bullet"):
            if not in_ul:
                parts.append("<ul>")
                in_ul = True
            parts.append(f"<li>{inner}</li>")
            continue

        close_ul()
        parts.append(wrap_block(style, inner))

    close_ul()
    return "".join(parts)


def main() -> None:
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2])
    doc = Document(str(src))
    body = to_html(doc)

    html_doc = (
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />'
        f"<title>{html.escape(src.stem)}</title><style>{CSS}</style></head>"
        f"<body>{body}</body></html>"
    )

    dst.parent.mkdir(parents=True, exist_ok=True)
    abs_dst = dst.resolve()
    with tempfile.TemporaryDirectory() as tmp:
        html_path = Path(tmp) / "doc.html"
        html_path.write_text(html_doc, encoding="utf-8")
        profile = Path(tmp) / "profile"
        subprocess.run(
            [
                EDGE,
                "--headless=new",
                "--disable-gpu",
                "--no-pdf-header-footer",
                f"--user-data-dir={profile}",
                "--virtual-time-budget=4000",
                f"--print-to-pdf={abs_dst}",
                html_path.as_uri(),
            ],
            check=True,
            capture_output=True,
        )

    size = abs_dst.stat().st_size if abs_dst.exists() else 0
    print(f"已生成 {dst}  ({size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
