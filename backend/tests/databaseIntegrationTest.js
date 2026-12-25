import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { pool } from '../db/databasePool.js'

const db = await pool.connect()
const id = randomUUID()
const other = randomUUID()
async function reject(sql, params, code) {
  await db.query('SAVEPOINT invalid_row')
  await assert.rejects(db.query(sql, params), { code })
  await db.query('ROLLBACK TO invalid_row')
}

try {
  await db.query('BEGIN')
  const user = "INSERT INTO users(id,email,name,password_hash) VALUES ($1,$2,'Test','placeholder') RETURNING role"
  const email = id + '@example.invalid'
  assert.equal((await db.query(user, [id,email])).rows[0].role, 'fan')
  await reject(user, [other,email.toUpperCase()], '23505')
  await reject("UPDATE users SET role='owner' WHERE id=$1", [id], '23514')
  await db.query("INSERT INTO teams VALUES ($1,'India'),($2,'Australia')", [id,other])
  await db.query("INSERT INTO players VALUES ($1,$1::uuid::text,'A'),($2,$2::uuid::text,'B')", [id,other])
  await db.query('INSERT INTO matches VALUES ($1,$1,$2,20)', [id,other])
  await db.query('INSERT INTO match_cycles VALUES ($1,1)', [id])
  await db.query('INSERT INTO innings VALUES ($1,1,1,$1)', [id])
  const predict = 'INSERT INTO predictions VALUES ($1,1,1,1,$2,$3)'
  await reject(predict, [id,id,'7+'], '23514')
  await db.query(predict, [id,id,'6-10'])
  await reject(predict, [id,id,'11+'], '23505')
  const ball = `INSERT INTO balls
    (match_id,seq,cycle,innings,over_number,batter_id,bowler_id,bat_runs,extras,extra_type,score_after)
    VALUES ($1,$2,1,1,1,$3,$4,0,$5,$6,'{}')`
  await db.query(ball, [id,1,id,other,1,'wide'])
  await reject(ball, [id,1,id,other,0,null], '23505')
  await db.query(ball, [id,2,id,other,1,'no_ball'])
  await db.query(ball, [id,3,id,other,0,null])
  const replay = await db.query('SELECT seq::int, is_legal FROM balls WHERE match_id=$1 AND seq > 1 ORDER BY seq', [id])
  assert.deepEqual(replay.rows, [{ seq: 2, is_legal: false }, { seq: 3, is_legal: true }])
  await db.query("INSERT INTO chat_messages(match_id,user_id,body) VALUES ($1,$2,'Hello')", [id,id])
  console.log('User, prediction, delivery, replay and chat checks passed')
} finally {
  // Leave no sample fans or matches in the database.
  await db.query('ROLLBACK')
  db.release()
  await pool.end()
}
