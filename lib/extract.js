const MODEL = 'claude-sonnet-5-5';

const TOOL = {
  name: 'record_events',
  description: 'Record every calendar event found in the input. Return an empty list if there are none.',
  input_schema: {
    type: 'object',
    properties: {
      events: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            date: { type: 'string', description: 'YYYY-MM-DD' },
            startTime: { type: ['string', 'null'], description: 'HH:MM 24-hour, null if no time given' },
            endTime: { type: ['string', 'null'], description: 'HH:MM 24-hour, null if not given' },
            location: { type: 'string' },
            notes: { type: 'string' },
            yearAssumed: { type: 'boolean', description: 'true if the year was not written and you inferred it' },
          },
          required: ['title', 'date'],
        },
      },
    },
    required: ['events'],
  },
};

const clean = (e) => ({
  title: String(e.title ?? '').trim(),
  date: String(e.date ?? ''),
  startTime: e.startTime || null,
  endTime: e.endTime || null,
  location: e.location || '',
  notes: e.notes || '',
  yearAssumed: !!e.yearAssumed,
});

async function extractEvents({ client, text, imageBase64, mediaType, today, timeZone }) {
  if (!text && !imageBase64) throw new Error('Provide text or an image');
  const content = [];
  if (imageBase64) content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } });
  content.push({
    type: 'text',
    text:
      `Today is ${today}; the user's timezone is ${timeZone}. Find every event with a date in the ${imageBase64 ? 'image' : 'text below'} and record it with record_events.\n` +
      `Rules: if no year is written, use the next upcoming occurrence of that date and set yearAssumed true. ` +
      `If no time is written, set startTime and endTime to null. Use 24-hour HH:MM. Put anything useful (cost, who, what to bring) in notes.` +
      (text ? `\n\n---\n${text}` : ''),
  });
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    tools: [TOOL],
    tool_choice: { type: 'tool', name: 'record_events' },
    messages: [{ role: 'user', content }],
  });
  const block = res.content.find((b) => b.type === 'tool_use');
  const events = (block?.input?.events ?? []).map(clean);
  return events.filter((e) => e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date));
}

module.exports = { extractEvents };
