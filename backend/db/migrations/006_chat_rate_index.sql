CREATE INDEX chat_messages_by_user_time ON chat_messages (user_id, created_at DESC);
