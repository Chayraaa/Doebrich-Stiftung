import { lazy, useLayoutEffect } from 'react'
import { useLocation, useNavigate, useParams, Navigate } from 'react-router-dom'
import { useData, can, types } from './core'
import { Load } from './ui'
const Workspace = lazy(() => import('./Workspace'))

export default function EditorRoute({ user }) {
  const { id, kind, code } = useParams(),
    navigate = useNavigate(),
    location = useLocation()
  const languages = useData('languages'),
    record = useData(id ? 'publications/' + id : null)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  const source = id ? record : languages
  if (!languages.data || !source.data)
    return <Load source={languages.error ? languages : source.error ? source : {}} />
  const pub = id
    ? record.data
    : {
        type: kind,
        parent_id: location.state?.parentId,
        permission_type: location.state?.permissionType || kind,
      }
  const scope = pub.permission_type || pub.type
  if (!Object.hasOwn(types, pub.type) || !can(user, scope + (id ? '.read' : '.create')))
    return <Navigate to="/" replace />
  const langs = languages.data.items
  const existing = pub.translations?.some((r) => r.language_code === code)
  if (
    !existing &&
    (!langs.some((l) => l.code === code) ||
      (id && (!can(user, scope + '.update') || pub.status === 'archived')))
  )
    return <Navigate to="/" replace />
  const state = location.state
  return (
    <Workspace
      key={id || kind + ':' + (state?.parentId || '')}
      initial={{ ...pub, language: code }}
      user={user}
      languages={langs}
      back={() =>
        navigate(state?.from || '/content', {
          state: { scroll: state?.scroll },
        })
      }
      selectLanguage={(lang) =>
        navigate((id ? '/editor/' + id : '/new/' + kind) + '/' + encodeURIComponent(lang), {
          state,
        })
      }
      created={(pid, newChild, permissionType) => {
        const parentPath = '/editor/' + pid + '/' + encodeURIComponent(code)
        navigate(newChild ? '/new/page/' + encodeURIComponent(code) : parentPath, {
          replace: true,
          state: newChild ? { parentId: pid, from: parentPath, permissionType } : state,
        })
      }}
    />
  )
}
