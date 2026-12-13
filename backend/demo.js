// Deterministic examples for an offline hackathon demo, not an AI simulation.
// Never send these inputs to an external service or save them on the server.
function short(value, length = 90) {
  return value.replace(/\s+/g, ' ').slice(0, length).trim();
}

function topicFor(context, message, previous) {
  const topics = [
    [/anime|manga/, 'anime', 'Have you watched any good anime lately?', 'What got you into that series?'],
    [/draw|\bart\b|sketch|paint/, 'drawing', 'What do you like drawing?', 'How did you get the idea for it?'],
    [/basketball|football|soccer|sport/, 'sports', 'Do you prefer playing or watching?', 'What do you enjoy most about it?'],
    [/music|band|song|guitar/, 'music', 'What have you been listening to lately?', 'Which song would you recommend first?'],
    [/game|minecraft|roblox/, 'games', 'What have you been playing lately?', 'What do you like most about it?'],
    [/book|read|novel/, 'books', 'Read anything good lately?', 'What made you pick that book?'],
  ];
  // Prefer the latest message when it changes the subject.
  const match = [message, context.common, previous].map((text) => topics.find(([pattern]) => pattern.test(text.toLowerCase()))).find(Boolean);
  if (match) return { name: match[1], question: match[2], followup: match[3] };
  const common = short(context.common.replace(/^(we (both )?(like|love|enjoy)|both (like|love)|i (like|love))\s+/i, ''));
  return common
    ? { name: common, question: `What do you enjoy most about ${common}?`, followup: 'How did you get into it?' }
    : { name: '', question: 'How has your day been?', followup: 'What has been the best part so far?' };
}

export function demoResponse({ mode, context, history, message }) {
  const previous = history.map((entry) => entry.content).join(' ');
  const conversation = `${previous} ${message}`;
  const topic = topicFor(context, message, previous);
  const all = `${Object.values(context).join(' ')} ${conversation}`.toLowerCase();
  const quiet = /shy|quiet|introvert|nervous|gentle|shorter/.test(`${context.personality} ${context.tone} ${message}`.toLowerCase());
  const formal = /respectful|formal|teacher|mentor/.test(`${context.tone} ${context.relationship}`.toLowerCase());
  const friend = /friend/.test(context.relationship.toLowerCase()) && !/new/.test(context.relationship.toLowerCase());
  const firstWord = short(context.person).split(/\s+/)[0];
  const name = /^[\p{L}][\p{L}'’-]{0,29}$/u.test(firstWord) && !/^(my|a|the|someone|new|friend|classmate)$/i.test(firstWord) ? firstWord : '';
  const greet = `${formal ? 'Hi' : 'Hey'}${name ? ` ${name}` : ''}`;
  const situation = context.situation.toLowerCase();
  let settingOpener = 'How has your day been so far?';
  if (/lunch|cafeteria/.test(situation)) settingOpener = 'Is this seat free?';
  else if (/class|lesson|homework|school/.test(situation)) settingOpener = 'What did you think of class today?';
  else if (/club|team|practice/.test(situation)) settingOpener = 'How did you get involved in this group?';
  else if (/online|text|dm|message/.test(situation)) settingOpener = 'How has your week been?';
  const boundary = /leave (me|them|her|him) alone|stop (texting|messaging|contacting)|not interested|said no|blocked me|doesn.t want to talk/.test(all);
  if (boundary) {
    const advice = 'Respect their answer. If they asked for no contact, do not send another message; put your energy into someone who wants to chat.';
    if (mode === 'starters') return {
      starters: ['No worries. Take care.', 'I understand. I’ll give you space.', 'Thanks for being clear.'], advice,
    };
    return { reply: mode === 'practice' ? 'Thanks for understanding. I need some space.' : 'It sounds like they have set a boundary. You do not need to convince them or send another opener.', advice };
  }
  const advice = quiet
    ? `Try one short question, then pause. If they seem happy to chat, ask: “${topic.followup}” It is okay to keep it brief.`
    : `Listen for one detail in their answer. You could follow up with “${topic.followup}” If they are busy or uninterested, give them space.`;
  if (mode === 'starters') {
    const variants = [
      `${greet}, ${settingOpener.charAt(0).toLowerCase()}${settingOpener.slice(1)}`,
      topic.name ? `${formal ? 'Hi' : 'Hey'}, I’m into ${topic.name} too. ${topic.question}` : `${greet}, what do you like doing after school?`,
      friend ? `Want to catch up sometime? ${topic.question}` : `${formal ? 'Hi' : 'Hey'}, mind if we chat for a bit? ${quiet ? '' : topic.question}`.trim(),
    ];
    if (/playful/i.test(context.tone) && topic.name) variants[2] = `${greet}, I need a recommendation: ${topic.question}`;
    // Offer fresh wording after a follow-up, rather than returning the same cards.
    if (history.length) variants[0] = `${formal ? 'Hi' : 'Hey'}, ${topic.question.charAt(0).toLowerCase()}${topic.question.slice(1)}`;
    return { starters: variants, advice };
  }
  if (mode === 'coach') {
    const followup = /what (should|can|do) i (say|ask)|next|follow.?up|they (said|replied)|shorter|rewrite/i.test(message);
    const rewrite = topic.name ? `Hey, ${topic.question.charAt(0).toLowerCase()}${topic.question.slice(1)}` : `Hey, ${settingOpener.charAt(0).toLowerCase()}${settingOpener.slice(1)}`;
    const observation = /[?]/.test(message)
      ? 'Your question gives them something to respond to.'
      : 'You have a starting point. Adding one easy question can help them respond.';
    const improvement = message.length > 200 ? 'Try shortening it to one thought and one question.' : 'Keep it low-pressure and use words that sound like you.';
    return {
      reply: followup
        ? `Building on your chat${topic.name ? ` about ${topic.name}` : ''}, you could ask: “${topic.followup}” Share a little of your own answer too.`
        : `${observation} ${improvement}\n\nOne option: “${rewrite}”${formal ? '\nKeep the greeting respectful for this relationship.' : ''}`,
      advice,
    };
  }
  let reply;
  if (/\b(bye|see you|gotta go)\b/i.test(message)) reply = 'See you! It was nice chatting.';
  else if (/seat|sit here|sit with/i.test(message)) reply = 'Yeah, this seat is free. How’s your day going?';
  else if (/\b(hi|hello|hey)\b/i.test(message) && message.length < 35) reply = `Hey! ${topic.question}`;
  else if (topic.name === 'drawing') reply = 'I’m trying out a few character sketches. Do you draw too?';
  else if (topic.name === 'anime') reply = history.length ? 'I like stories with interesting characters. What kind of series do you usually go for?' : 'I’ve been looking for something new to watch. What would you recommend?';
  else if (topic.name) reply = history.length ? `That’s interesting! ${topic.followup}` : `Yeah, I’m into ${topic.name}. ${topic.question}`;
  else reply = history.length ? 'Oh, interesting. What was that like for you?' : 'Hey, good to meet you. How’s your day going?';
  const nextStep = /seat|sit here|sit with/i.test(message)
    ? 'If they invite you to sit, thank them and answer their question about your day. Ask one easy question back; give them space if they are busy.'
    : advice;
  return { reply, advice: nextStep };
}
