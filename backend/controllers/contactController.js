'use strict';

const DB = require('../data/db');

const submit = (req, res) => {
  const { name, email, subject, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ error:'Name, email and message required' });
  }

  const entry = {
    id: require('crypto').randomUUID(),
    name,
    email,
    subject,
    message,
    createdAt: new Date().toISOString()
  };

  DB.insert('contacts', entry);

  return res.json({ success:true });
};

module.exports = { submit };