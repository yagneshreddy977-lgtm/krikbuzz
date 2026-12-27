import React, { useEffect } from 'react'
import '../styles/notFoundPage.css'

export function NotFoundPage({ title = 'Page not found', message = 'This link may be out of date.' }) {
  useEffect(() => { document.title = `${title} · Krikbuzz` }, [title])

  return <section className="not-found" aria-labelledby="not-found-title">
    <div className="not-found-score" aria-hidden="true">
      <span className="not-found-four not-found-four-left">4</span>
      <span className="not-found-ball" />
      <span className="not-found-four not-found-four-right">4</span>
    </div>
    <h1 id="not-found-title"><span className="visually-hidden">404 </span>{title}</h1>
    <p>{message}</p>
    <a className="primary-action" href="/#matches">Back to matches <span aria-hidden="true">→</span></a>
  </section>
}
