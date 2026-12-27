import validator from 'validator'

function validateCredentials({ requireName }) {
  return (req, res, next) => {
    const { email, password, name } = req.body ?? {}
    const address = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!validator.isEmail(address)) {
      return res.status(400).json({ error: 'Enter a valid email address.' })
    }
    // bcrypt only uses the first 72 bytes. Reject longer passwords.
    const minimumLength = requireName ? 8 : 1
    if (typeof password !== 'string' || password.length < minimumLength || Buffer.byteLength(password) > 72) {
      const error = requireName ? 'Use at least 8 characters and at most 72 bytes for your password.' : 'Enter a password of up to 72 bytes.'
      return res.status(400).json({ error })
    }
    const displayName = typeof name === 'string' ? name.trim() : ''
    if (requireName && (!displayName || displayName.length > 80 || /[\x00-\x1f\x7f]/.test(displayName))) {
      return res.status(400).json({ error: 'Enter a name with 1 to 80 characters.' })
    }
    req.credentials = { email: address, password, name: displayName }
    next()
  }
}

export const validateSignup = validateCredentials({ requireName: true })
export const validateLogin = validateCredentials({ requireName: false })
