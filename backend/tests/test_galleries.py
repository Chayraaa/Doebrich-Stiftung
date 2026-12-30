import pytest
from werkzeug.exceptions import BadRequest

from app.services.publications.galleries import group_images
from app.services.publications.versions import media_ids


def test_gallery_conversion_preserves_order_and_boundaries():
    a, b = [dict(type="image", attrs=dict(mediaId=i)) for i in (1, 2)]
    text = dict(type="paragraph")
    link = dict(type="image", attrs=dict(mediaId=3, display="preview"))
    doc = dict(type="doc", content=[a, text, b, a, link, b])
    result = group_images(doc)
    assert result["content"] == [a, text, dict(type="gallery", content=[b, a]), link, b]
    assert media_ids(result) == {1, 2, 3}
    assert group_images(result) == result


@pytest.mark.parametrize("other", [[], [{"type": "paragraph"}],
                                  [{"type": "image", "attrs": {"mediaId": 2, "display": "download"}}]])
def test_gallery_requires_multiple_embedded_images(other):
    children = [dict(type="image", attrs=dict(mediaId=1)), *other]
    with pytest.raises(BadRequest):
        media_ids(dict(type="doc", content=[dict(type="gallery", content=children)]))
