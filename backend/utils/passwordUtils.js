import bcrypt from 'bcryptjs'

export function hashPassword(password) {
  return bcrypt.hash(password, 12)
}

// Spend the same work on a missing account as on a wrong password.
const fallback = bcrypt.hashSync('unused', 12)
export async function matchesPassword(password, hash) {
  const valid = await bcrypt.compare(password, hash || fallback)
  return Boolean(hash && valid)
}
