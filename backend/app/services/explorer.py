from collections import defaultdict
from datetime import datetime, timezone
from pathlib import PurePath
from unicodedata import normalize
from uuid import uuid4

from flask_security import current_user
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound

from ..extensions import db
from ..models import ExplorerNode as Node, ExplorerAccess as Access, ExplorerVersion as Version
from ..models import ExplorerRemoval, User, Role
from ..permissions import Permission
from .users import audit

ACTIONS = {p.value.split(".")[1] for p in Permission if p.startswith("explorer.")} - {"full_access"}
ROOT = "root"


def clean_name(value):
    """Return a single normalized file or folder name without path components."""
    name = normalize("NFC", value.strip())
    if not name or len(name) > 255 or name in (".", "..") or not name.isprintable() or any(
        c in name for c in "/\\"
    ):
        raise BadRequest("invalid_name")
    return name


def record(node, action):
    """Record an operation without disclosing names or paths to audit readers."""
    audit(current_user, f"explorer.{action}:{node.id}")


class Directory:
    """Request-local directory snapshot. Writers serialize on the permanent root row."""

    def __init__(self, write=False, *, import_path=None):
        db.session.execute(db.select(Node.id).filter_by(id=ROOT)
                           .with_for_update(read=not write)).scalar_one()
        query = db.select(Node)
        if import_path:
            # Only the existing ancestors and siblings at the insertion point are needed.
            parents = [ROOT]
            for name in import_path[:-1]:
                ident = db.session.scalar(db.select(Node.id).filter_by(
                    parent_id=parents[-1], folder=True, name=name, deleted_at=None))
                if not ident:
                    break
                parents.append(ident)
            query = query.where(db.or_(Node.id.in_(parents), Node.parent_id == parents[-1]))
        self.nodes = {n.id: n for n in db.session.scalars(query)}
        self.children = defaultdict(list)
        for node in self.nodes.values():
            self.children[node.parent_id].append(node)
        self.rules = defaultdict(list)
        for rule in db.session.scalars(db.select(Access)):
            self.rules[rule.node_id].append(rule)
        self.roles = {r.id for r in current_user.roles}
        self.full = current_user.has_permission("explorer.full_access")
        self.allowed = {a for a in ACTIONS if current_user.has_permission("explorer." + a)}
        self.effective = {}
        latest = db.select(db.func.max(Version.id)).group_by(Version.node_id)
        if import_path:
            latest = latest.where(Version.node_id.in_(self.nodes))
        self.versions = {v.node_id: v for v in db.session.scalars(
            db.select(Version).where(Version.id.in_(latest)))}

    def rights(self, node):
        """Intersect global permissions with matching inherited and local grants."""
        if self.full:
            return ACTIONS
        if node.id not in self.effective:
            granted = set()
            if node.inherit and node.parent_id:
                granted.update(self.rights(self.nodes[node.parent_id]))
            for rule in self.rules[node.id]:
                if rule.user_id == current_user.id or rule.role_id in self.roles:
                    granted.update(rule.permissions)
            self.effective[node.id] = granted & self.allowed
        return self.effective[node.id]

    def ancestors(self, node):
        """Yield parents up to and including the storage root."""
        while node.parent_id:
            node = self.nodes[node.parent_id]
            yield node

    def get(self, ident, action="read", *, trash=False, folder=False):
        """Resolve an accessible node without revealing hidden or deleted paths."""
        node = self.nodes.get(ident)
        if (not node or "read" not in self.rights(node) or bool(node.deleted_at) != trash
                or any(p.deleted_at for p in self.ancestors(node))):
            raise NotFound()
        if action not in self.rights(node):
            raise Forbidden()
        if folder and not node.folder:
            raise BadRequest()
        return node

    def listing(self):
        """Return visible entries only; mount independently shared folders at the top."""
        items = []
        for n in self.nodes.values():
            rights = self.rights(n)
            if "read" not in rights or any(p.deleted_at for p in self.ancestors(n)):
                continue
            if n.deleted_at and not rights.intersection({"restore", "purge"}):
                continue
            parent = self.nodes.get(n.parent_id)
            visible_parent = parent and "read" in self.rights(parent)
            v = self.versions.get(n.id)
            items.append(dict(id=n.id, name=n.name, folder=n.folder,
                              parent_id=n.parent_id if visible_parent else None,
                              deleted=bool(n.deleted_at), updated_at=n.updated_at.isoformat(),
                              size=v.size if v else None, mime_type=v.mime_type if v else None,
                              permissions=sorted(rights)))
        return items

    def available(self, parent, name, exclude=None):
        """Reject conflicting sibling names, ignoring entries in the trash."""
        if any(c.id != exclude and not c.deleted_at and c.name.casefold() == name.casefold()
               for c in self.children[parent.id]):
            raise Conflict("name_taken")

    def create(self, parent, name, folder):
        """Create a node inheriting the destination's access rules."""
        name = clean_name(name)
        self.available(parent, name)
        if sum(1 for _ in self.ancestors(parent)) >= 63:
            raise Conflict("too_deep")
        node = Node(id=str(uuid4()), name=name, folder=folder, parent_id=parent.id,
                    created_by=current_user.id, inherit=True)
        db.session.add(node)
        db.session.flush()
        self.nodes[node.id] = node
        self.children[parent.id].append(node)
        return node

    def subtree(self, node):
        """Yield a node and its descendants, including separately trashed items."""
        yield node
        for child in self.children[node.id]:
            yield from self.subtree(child)

    def change(self, node, action, data):
        """Rename, move, trash, restore or purge a checked subtree."""
        if node.id == ROOT:
            raise Forbidden()
        parent = self.get(node.parent_id, action, folder=True)
        branch = list(self.subtree(node))
        if any(not {"read", action} <= self.rights(c) for c in branch):
            raise Forbidden()
        if action == "rename":
            name = clean_name(data["name"])
            if not node.folder and PurePath(name).suffix.lower() != PurePath(node.name).suffix.lower():
                raise BadRequest("file_extension")
            self.available(parent, name, node.id)
            node.name = name
        elif action == "move":
            target = self.get(data["destination"], "move", folder=True)
            if target in branch or target == parent:
                raise Conflict("invalid_destination")
            if ("create_folder" if node.folder else "upload") not in self.rights(target):
                raise Forbidden()
            if any(not c.folder and "download" not in self.rights(c) for c in branch):
                raise Forbidden()
            if not self.full and any(self.rules[c.id] or not c.inherit for c in branch):
                raise Forbidden()
            if not self.full and self.boundary(parent) != self.boundary(target):
                raise Forbidden()
            delta = len(list(self.ancestors(target))) - len(list(self.ancestors(parent)))
            if any(len(list(self.ancestors(c))) + delta > 63 for c in branch):
                raise Conflict("too_deep")
            self.available(target, node.name)
            self.children[parent.id].remove(node)
            self.children[target.id].append(node)
            node.parent_id = target.id
        elif action == "delete":
            node.deleted_at = datetime.now(timezone.utc)
        elif action == "restore":
            self.available(parent, node.name)
            node.deleted_at = None
        elif action == "purge":
            ids = [c.id for c in branch]
            for key in db.session.scalars(db.select(Version.object_key).where(Version.node_id.in_(ids))):
                db.session.add(ExplorerRemoval(object_key=key))
            for model in (Access, Version):
                db.session.execute(db.delete(model).where(model.node_id.in_(ids)))
            db.session.execute(db.delete(Node).where(Node.id.in_(ids)))
        else:
            raise BadRequest()
        record(node, action)

    def boundary(self, folder):
        """Return the closest folder defining a distinct access policy."""
        for n in (folder, *self.ancestors(folder)):
            if not n.inherit or self.rules[n.id]:
                return n.id

    def access(self, node):
        """Return directly assigned grants and the caller's delegation ceiling."""
        return dict(revision=node.revision, inherit=node.inherit, full=self.full,
                    grantable=sorted(self.rights(node) if self.full else self.rights(node) - {"manage_permissions"}),
                    rules=[dict(user_id=r.user_id, role_id=r.role_id, permissions=r.permissions)
                           for r in self.rules[node.id]])

    def replace_access(self, node, data):
        """Replace explicit grants atomically, preserving rights outside delegated authority."""
        if node.revision != data["revision"]:
            raise Conflict("acl_changed")
        if data["inherit"] != node.inherit and (not self.full or node.id == ROOT):
            raise Forbidden()
        old = {(r.user_id, r.role_id): set(r.permissions) for r in self.rules[node.id]}
        new = {}
        for rule in data["rules"]:
            uid, rid = rule.get("user_id"), rule.get("role_id")
            rights = set(rule["permissions"])
            if bool(uid) == bool(rid) or (uid, rid) in new or "read" not in rights or not rights <= ACTIONS:
                raise BadRequest()
            if uid:
                user = db.session.get(User, uid)
                if not user or not user.active:
                    raise BadRequest()
            elif not db.session.get(Role, rid):
                raise BadRequest()
            new[uid, rid] = rights
        ceiling = set(self.access(node)["grantable"])
        for key in old.keys() | new.keys():
            if not (old.get(key, set()) ^ new.get(key, set())) <= ceiling:
                raise Forbidden()
        db.session.execute(db.delete(Access).filter_by(node_id=node.id))
        db.session.flush()
        for (uid, rid), rights in new.items():
            db.session.add(Access(node_id=node.id, user_id=uid, role_id=rid, permissions=sorted(rights)))
        node.inherit = data["inherit"]
        node.revision += 1
        record(node, "access")
