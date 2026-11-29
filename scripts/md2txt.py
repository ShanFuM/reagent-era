"""把 Markdown 转成适合提交的纯文本（TXT）。

只处理本文档用到的语法：标题、表格、列表、加粗、引用、分隔线。
"""

import re
import sys


def convert(src: str) -> str:
    lines = src.splitlines()
    out: list[str] = []
    in_table = False

    for raw in lines:
        line = raw.rstrip()

        # 表格分隔行直接丢掉
        if line.startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                continue
            if not in_table:
                in_table = True
            out.append("  " + " | ".join(cells))
            continue

        if in_table and not line.startswith("|"):
            in_table = False
            out.append("")

        if re.fullmatch(r"-{3,}", line.strip()):
            out.append("")
            out.append("-" * 60)
            out.append("")
            continue

        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            level = len(m.group(1))
            text = re.sub(r"\*\*(.+?)\*\*", r"\1", m.group(2))
            out.append("")
            if level == 1:
                out.append(text)
                out.append("=" * len(text))
            elif level == 2:
                out.append(text)
                out.append("-" * len(text))
            else:
                out.append(text)
            out.append("")
            continue

        if line.startswith("> "):
            out.append("  " + line[2:])
            continue

        text = re.sub(r"\*\*(.+?)\*\*", r"\1", line)
        text = re.sub(r"`(.+?)`", r"\1", text)
        out.append(text)

    # 压缩连续空行
    result = "\n".join(out)
    result = re.sub(r"\n{3,}", "\n\n", result)
    return result.strip() + "\n"


if __name__ == "__main__":
    source = open(sys.argv[1], encoding="utf-8").read()
    open(sys.argv[2], "w", encoding="utf-8", newline="\r\n").write(convert(source))
    print("已生成", sys.argv[2])
