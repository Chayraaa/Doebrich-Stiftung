export function fullName(user) {
  return [user.first_name, user.last_name].filter(part => part && part !== '-').join(' ')
}

export function displayName(user) {
  const name = fullName(user)
  return name && user.username ? name + ' (' + user.username + ')' : name || user.username || user.email
}
