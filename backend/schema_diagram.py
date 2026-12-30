"""Generate the README's live schema from registered SQLAlchemy models."""
from pathlib import Path

from sqlalchemy import UniqueConstraint
from sqlalchemy.dialects.postgresql import dialect

from app import models  # Register all tables, including Flask-Security mixins.
from app.extensions import db

README = Path(__file__).resolve().parents[1] / "README.md"
START = "<!-- schema:start -->"
END = "<!-- schema:end -->"


def diagram():
    """Render tables, column keys and foreign-key relationships as Mermaid."""
    lines = ["```mermaid", "erDiagram"]
    relations = []
    postgres = dialect()
    for table in sorted(db.metadata.tables.values(), key=lambda t: t.name):
        lines.append(f"    {table.name} {{")
        unique = {tuple(c.columns.keys()) for c in table.constraints
                  if isinstance(c, UniqueConstraint)}
        unique.update(tuple(i.columns.keys()) for i in table.indexes
                      if i.unique and i.dialect_options["postgresql"]["where"] is None)
        for column in sorted(table.columns, key=lambda c: not c.primary_key):
            datatype = column.type.compile(dialect=postgres).lower().replace(" ", "_")
            keys = []
            if column.primary_key:
                keys.append("PK")
            if column.foreign_keys:
                keys.append("FK")
            if (column.name,) in unique:
                keys.append("UK")
            attr = f"        {datatype} {column.name}"
            if keys:
                attr += " " + ", ".join(keys)
            if column.nullable:
                attr += ' "nullable"'
            lines.append(attr)
        lines.append("    }")
        for fk in sorted(table.foreign_key_constraints, key=lambda f: tuple(f.column_keys)):
            parent = "|o" if any(c.nullable for c in fk.columns) else "||"
            identifying = all(c.primary_key for c in fk.columns)
            single = tuple(fk.column_keys) in unique or (
                identifying and len(fk.columns) == len(table.primary_key.columns))
            link = "--" if identifying else ".."
            child = "o|" if single else "o{"
            label = ", ".join(fk.column_keys)
            relations.append(f'    {fk.referred_table.name} {parent}{link}{child} {table.name} : "{label}"')
    return "\n".join([*lines, *relations, "```"])


def updated(text):
    """Replace only the generated section, preserving the planned CMS diagrams."""
    if text.count(START) != 1 or text.count(END) != 1 or text.index(START) >= text.index(END):
        raise ValueError("Expected one pair of schema markers in README.md")
    return text.split(START)[0] + START + "\n" + diagram() + "\n" + END + text.split(END)[1]


if __name__ == "__main__":
    original = README.read_text(encoding="utf-8")
    result = updated(original)
    if original != result:
        README.write_text(result, encoding="utf-8")
