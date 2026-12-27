import React, { useEffect, useRef, useState } from 'react'
import { fanRequest } from '../api/fanApi.js'

const suggestions = ['Who is the top scorer?', 'How many sixes have been hit?', 'What is the current run rate?', 'What is the target?']

export function AskMatch({ matchId }) {
  const [question, setQuestion] = useState('')
  const [answers, setAnswers] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inflight = useRef(null)
  useEffect(() => () => inflight.current?.abort(), [])

  async function ask(message) {
    const text = message.trim()
    if (!text || inflight.current) return
    const request = new AbortController()
    inflight.current = request
    setBusy(true)
    setError('')
    setQuestion(text)
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6500)])
      const response = await fanRequest(matchId, 'ask', { signal, body: { question: text } })
      if (request.signal.aborted) return
      setAnswers(items => [{ ...response, question: text }, ...items].slice(0, 6))
      setQuestion('')
    } catch (failure) {
      if (!request.signal.aborted) setError(failure.message)
    } finally {
      if (!request.signal.aborted) setBusy(false)
      inflight.current = null
    }
  }

  return <div className="fan-panel">
    <div className="fan-panel-body">
      <p>Ask about the current match. Answers use the saved scorecard.</p>
      <div className="fan-actions ask-suggestions" aria-label="Suggested questions">
        {suggestions.map(text => <button className="secondary-button" key={text} type="button"
          disabled={busy} onClick={() => ask(text)}>{text}</button>)}
      </div>
      <form className="chat-form" onSubmit={event => { event.preventDefault(); void ask(question) }}>
        <label>Your question <input value={question} onChange={event => setQuestion(event.target.value)}
          maxLength={240} readOnly={busy} required /></label>
        <button disabled={busy || !question.trim()}>{busy ? 'Checking…' : 'Ask'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite" className="ask-answers">
        {answers.map(({ question: prompt, answer, mode, sequence }, index) =>
          <article key={prompt + index} className="ask-answer">
            <h3>{prompt}</h3><p>{answer}</p>
            <small>{mode === 'ai' ? 'AI-assisted · verified scorecard' : 'Scorecard answer'} · Through delivery {sequence}</small>
          </article>)}
      </div>
    </div>
  </div>
}
