from schema_diagram import README, updated


def test_readme_schema_matches_models():
    text = README.read_text(encoding="utf-8")
    assert updated(text) == text, "Run python backend/schema_diagram.py from the repository root"
