'use strict';

const { sameOrigin } = require('../lib/portfolio-server');

module.exports = async function ask(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Open Ask Anything from the portfolio.' });
  if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).json({ error: 'Expected JSON.' });

  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 220) return res.status(400).json({ error: 'Enter a question of up to 220 characters.' });

  const replies = [
    'The answer might be hiding in plain sight. Have a look around :)',
    'That sounds like a good one for your search bar. Give it a try :)',
    'I’m saving the tokens for another day. Try the projects page or search it yourself :)',
    'Good question. I will leave this little investigation to you :)'
  ];
  return res.status(200).json({
    answer: replies[Math.floor(Math.random() * replies.length)],
    sources: [],
    local: true
  });
};
