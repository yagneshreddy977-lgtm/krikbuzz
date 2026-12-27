// From Uiverse.io by Maximinodotpy - https://uiverse.io/Maximinodotpy/thin-sheep-13
// MIT License, Copyright (c) Maximinodotpy (Maxim Maeder)
import React, { useId, useState } from 'react'
import '../styles/floatingInput.css'

export function FloatingInput({ label, type = 'text', icon, ...inputProps }) {
  const id = useId()
  const [revealed, setRevealed] = useState(false)
  const password = type === 'password'

  return <div className="krik-floating" data-icon={icon} data-password={password || undefined}>
    {icon && <span className="krik-floating-icon" aria-hidden="true">{icon === 'email' ? '@' : ''}</span>}
    <input {...inputProps} id={id} type={revealed && password ? 'text' : type} placeholder=" " required />
    <label htmlFor={id}>{label}</label>
    {password && <button type="button" className="krik-floating-toggle" onClick={() => setRevealed(value => !value)}
      aria-pressed={revealed} aria-label={revealed ? 'Hide password' : 'Show password'}>
      <span className="krik-floating-eye" aria-hidden="true" />
    </button>}
  </div>
}
