const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

// trimmed single-line text with a maximum length
function text(value, label, max = 80, required = true) {
  const v = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (required && !v) fail(`${label} is required`);
  if (v.length > max) fail(`${label} is too long`);
  return v;
}

module.exports = { fail, text };
