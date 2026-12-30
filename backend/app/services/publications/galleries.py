from itertools import groupby


def embedded_image(node):
    """Identify an embedded image rather than a download or preview link."""
    return (isinstance(node, dict) and node.get("type") == "image"
            and isinstance(node.get("attrs"), dict)
            and node["attrs"].get("display", "embed") == "embed"
            and not node.get("content"))


def group_images(document):
    """Wrap consecutive top-level embedded images without moving other blocks."""
    blocks = []
    for images, run in groupby(document.get("content", []), embedded_image):
        nodes = list(run)
        if images and len(nodes) > 1:
            blocks.append({"type": "gallery", "content": nodes})
        else:
            blocks.extend(nodes)
    return {**document, "content": blocks} if blocks else document
