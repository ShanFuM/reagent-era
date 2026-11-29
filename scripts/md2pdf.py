"""把 Markdown 渲染成适合打印的 HTML，再调用 Edge 的无头模式导出 PDF。

用法：
    python scripts/md2pdf.py <输入.md> <输出.pdf>

只支持本项目文档用到的语法：标题、表格、列表、加粗、行内代码、引用、分隔线。
"""

import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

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
h1 {
  font-size: 20pt;
  text-align: center;
  margin: 0 0 6pt;
  letter-spacing: 1px;
}
h2 {
  font-size: 13.5pt;
  margin: 20pt 0 8pt;
  padding-bottom: 4pt;
  border-bottom: 1.5px solid #2a3d5c;
  color: #12325c;
  page-break-after: avoid;
}
h3 {
  font-size: 11.5pt;
  margin: 14pt 0 6pt;
  color: #1f4e79;
  page-break-after: avoid;
}
h4 { font-size: 10.5pt; margin: 10pt 0 4pt; }
p { margin: 5pt 0; }
ul, ol { margin: 5pt 0 5pt 18pt; padding: 0; }
li { margin: 2pt 0; }
strong { color: #0d2b52; }
code {
  font-family: Consolas, "Courier New", monospace;
  font-size: 9.5pt;
  background: #f0f3f8;
  padding: 1px 4px;
  border-radius: 3px;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin: 8pt 0;
  font-size: 9pt;
  page-break-inside: avoid;
}
th, td {
  border: 1px solid #c3ccdb;
  padding: 5pt 7pt;
  text-align: left;
  vertical-align: top;
}
th { background: #eef2f8; font-weight: 600; }
blockquote {
  margin: 8pt 0;
  padding: 6pt 10pt;
  border-left: 3px solid #8ea9c9;
  background: #f6f8fb;
  color: #3b4a60;
  font-size: 9.5pt;
}
hr {
  border: none;
  border-top: 1px solid #d8dfe9;
  margin: 14pt 0;
}
"""


def inline(text: str) -> str:
    out = html.escape(text)
    out = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", out)
    out = re.sub(r"`(.+?)`", r"<code>\1</code>", out)
    return out


def convert(md: str) -> str:
    lines = md.splitlines()
    body: list[str] = []
    table_rows: list[str] = []
    list_tag: str | None = None
    quote_lines: list[str] = []

    def close_list() -> None:
        nonlocal list_tag
        if list_tag:
            body.append(f"</{list_tag}>")
            list_tag = None

    def flush_quote() -> None:
        nonlocal quote_lines
        if quote_lines:
            body.append("<blockquote>" + "<br />".join(quote_lines) + "</blockquote>")
            quote_lines = []

    def flush_table() -> None:
        nonlocal table_rows
        if not table_rows:
            return
        rows = [r for r in table_rows if not all(re.fullmatch(r":?-{2,}:?", c) for c in r if c)]
        if not rows:
            table_rows = []
            return
        header, *rest = rows
        parts = ["<table><thead><tr>"]
        parts += [f"<th>{inline(c)}</th>" for c in header]
        parts.append("</tr></thead><tbody>")
        for row in rest:
            parts.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in row) + "</tr>")
        parts.append("</tbody></table>")
        body.append("".join(parts))
        table_rows = []

    for raw in lines:
        line = raw.rstrip()

        if line.startswith("|"):
            close_list()
            flush_quote()
            table_rows.append([c.strip() for c in line.strip().strip("|").split("|")])
            continue
        flush_table()

        if not line.strip():
            close_list()
            flush_quote()
            continue

        if re.fullmatch(r"-{3,}", line.strip()):
            close_list()
            flush_quote()
            body.append("<hr />")
            continue

        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            close_list()
            flush_quote()
            level = len(m.group(1))
            body.append(f"<h{level}>{inline(m.group(2))}</h{level}>")
            continue

        if line.startswith("> "):
            close_list()
            quote_lines.append(inline(line[2:]))
            continue
        flush_quote()

        m = re.match(r"^[-*]\s+(.*)$", line)
        if m:
            if list_tag != "ul":
                close_list()
                body.append("<ul>")
                list_tag = "ul"
            body.append(f"<li>{inline(m.group(1))}</li>")
            continue

        m = re.match(r"^\d+\.\s+(.*)$", line)
        if m:
            if list_tag != "ol":
                close_list()
                body.append("<ol>")
                list_tag = "ol"
            body.append(f"<li>{inline(m.group(1))}</li>")
            continue

        close_list()
        body.append(f"<p>{inline(line.strip())}</p>")

    close_list()
    flush_table()
    return "\n".join(body)


def main() -> None:
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2])
    md = src.read_text(encoding="utf-8")
    html_doc = (
        "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\" />"
        f"<title>{html.escape(src.stem)}</title><style>{CSS}</style></head>"
        f"<body>{convert(md)}</body></html>"
    )

    dst.parent.mkdir(parents=True, exist_ok=True)
    abs_dst = dst.resolve()
    with tempfile.TemporaryDirectory() as tmp:
        html_path = Path(tmp) / "doc.html"
        html_path.write_text(html_doc, encoding="utf-8")
        # 必须给独立 profile，否则 Edge 会复用已有实例，print-to-pdf 静默失败
        # 输出路径必须是绝对路径，否则 Edge 按自己的工作目录解析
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

    size = dst.stat().st_size if dst.exists() else 0
    print(f"已生成 {dst}  ({size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
