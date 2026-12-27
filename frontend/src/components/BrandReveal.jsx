import React, { useEffect } from 'react'
import '../styles/brandReveal.css'

const revealDuration = 4800

export function BrandReveal({ onFinish }) {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timeout = window.setTimeout(onFinish, reducedMotion ? 850 : revealDuration)
    window.addEventListener('keydown', onFinish, { once: true })
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('keydown', onFinish)
    }
  }, [onFinish])

  return <div className="brand-reveal" style={{ '--reveal-duration': `${revealDuration}ms` }} aria-hidden="true" onClick={onFinish}>
    <div className="brand-reveal-stage">
      <span className="brand-reveal-crease" />
      <span className="brand-reveal-wicket"><i /><i /><i /></span>
      <span className="brand-reveal-flight"><i className="brand-reveal-ball" /></span>
      <span className="brand-reveal-impact" />
      <span className="brand-reveal-wordmark">
        <span className="brand-reveal-mark">
          <span className="brand-reveal-mark-wicket"><i /><i /><i /></span>
          <span className="brand-reveal-mark-ball" />
        </span>
        <span className="brand-reveal-name">Krikbuzz</span>
      </span>
    </div>
  </div>
}
