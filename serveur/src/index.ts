import express from 'express';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';

type Participant = {
  pseudo: string;
  room: string | null;
};

type Poll = {
  id: number;
  room: string;
  question: string;
  choices: string[];
  open: boolean;
};

type Vote = {
  pollId: Poll['id'];
  pseudo: Participant['pseudo'];
  choice: string;
};

type Session = Participant & { key: string };
type TimedPoll = Poll & { endsAt: number | null };
type Reply = (answer: { ok: true; pollId?: number } | { ok: false; error: string }) => void;

const rooms = ['Salle A', 'Salle B', 'Salle C'];
const sessions = new Map<string, Session>();
const online = new Map<string, string>();
const polls = new Map<string, TimedPoll>();
const votes = new Map<number, Map<string, Vote>>();
const timers = new Map<string, NodeJS.Timeout>();
let nextId = 1;

const app = express();
app.get('/health', (_req, res) => res.send('OK'));
const server = createServer(app);
const io = new Server(server, { transports: ['websocket'] });
const participants = io.of('/');
const admin = io.of('/animateur');

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return (value as Record<string, unknown>)[key];
}

function roomState(room: string) {
  const members = [...online.keys()].filter(pseudo => sessions.get(pseudo)?.room === room);
  const poll = polls.get(room) ?? null;
  const ballots = poll ? [...(votes.get(poll.id)?.values() ?? [])] : [];
  return {
    room,
    members,
    poll,
    results: poll?.choices.map(choice => ({
      choice,
      count: ballots.filter(vote => vote.choice === choice).length
    })) ?? [],
    votedPresent: ballots.filter(vote => members.includes(vote.pseudo)).length
  };
}

function publish(room: string) {
  const state = roomState(room);
  participants.to(room).emit('salle:etat', state);
  admin.emit('salle:etat', state);
}

function closePoll(room: string) {
  const poll = polls.get(room);
  if (!poll?.open) return false;
  poll.open = false;
  clearTimeout(timers.get(room));
  timers.delete(room);
  publish(room);
  return true;
}

participants.use((socket, next) => {
  const pseudo = clean(socket.handshake.auth.pseudo);
  const key = clean(socket.handshake.auth.key);
  if (!pseudo) return next(new Error('Le pseudo est obligatoire.'));
  if (pseudo.length > 30) return next(new Error('Le pseudo est limité à 30 caractères.'));

  const taken = [...online.keys()].some(name => name !== pseudo && name.toLowerCase() === pseudo.toLowerCase());
  if (taken) return next(new Error('Ce pseudo est déjà pris.'));

  const known = sessions.get(pseudo);
  const previous = online.get(pseudo);
  const returning = known !== undefined && known.key === key;
  if (previous && !returning) return next(new Error('Ce pseudo est déjà pris.'));
  if (previous) participants.sockets.get(previous)?.disconnect(true);

  const session: Session = returning ? known : { pseudo, room: null, key: randomUUID() };
  sessions.set(pseudo, session);
  online.set(pseudo, socket.id);
  next();
});

participants.on('connection', socket => {
  const pseudo = clean(socket.handshake.auth.pseudo);
  const session = sessions.get(pseudo);
  if (!session) return socket.disconnect(true);

  function sendSession(room: string | null) {
    const poll = room ? polls.get(room) : undefined;
    const choice = poll ? votes.get(poll.id)?.get(pseudo)?.choice : undefined;
    socket.emit('participant:session', {
      key: session?.key,
      rooms,
      room,
      vote: poll && choice ? { pollId: poll.id, choice } : null
    });
  }

  if (session.room) socket.join(session.room);
  sendSession(session.room);
  if (session.room) publish(session.room);

  socket.on('salle:rejoindre', (value: unknown, reply: Reply) => {
    if (typeof reply !== 'function') return;
    const room = clean(value);
    if (!rooms.includes(room)) return reply({ ok: false, error: 'Salle inconnue.' });
    const previous = session.room;
    if (previous && previous !== room) socket.leave(previous);
    session.room = room;
    socket.join(room);
    sendSession(room);
    if (previous && previous !== room) publish(previous);
    publish(room);
    reply({ ok: true });
  });

  socket.on('sondage:voter', (data: unknown, reply: Reply) => {
    if (typeof reply !== 'function') return;
    const pollId = field(data, 'pollId');
    const choice = clean(field(data, 'choice'));
    const room = session.room;
    const poll = room ? polls.get(room) : undefined;
    if (!room || !poll) {
      return reply({ ok: false, error: 'Vous êtes hors de la salle de ce sondage.' });
    }
    if (poll.id !== pollId) {
      return reply({ ok: false, error: 'Ce sondage n’est plus en cours.' });
    }
    if (!poll.open || (poll.endsAt !== null && Date.now() >= poll.endsAt)) {
      closePoll(room);
      return reply({ ok: false, error: 'Ce sondage est clos.' });
    }
    if (!poll.choices.includes(choice)) return reply({ ok: false, error: 'Choix inconnu.' });
    const ballots = votes.get(poll.id);
    if (!ballots || ballots.has(pseudo)) {
      return reply({ ok: false, error: 'Vous avez déjà voté.' });
    }
    ballots.set(pseudo, { pollId: poll.id, pseudo, choice });
    reply({ ok: true, pollId: poll.id });
    publish(room);
  });

  socket.on('disconnect', () => {
    if (online.get(pseudo) !== socket.id) return;
    online.delete(pseudo);
    if (session.room) publish(session.room);
  });
});

admin.use((socket, next) => {
  const token = process.env.ADMIN_TOKEN;
  if (!token || socket.handshake.auth.token !== token) return next(new Error('Token animateur incorrect.'));
  next();
});

admin.on('connection', socket => {
  socket.emit('animateur:etat', rooms.map(roomState));

  socket.on('sondage:ouvrir', (data: unknown, reply: Reply) => {
    if (typeof reply !== 'function') return;
    const room = clean(field(data, 'room'));
    const question = clean(field(data, 'question'));
    const rawChoices = field(data, 'choices');
    const choices = Array.isArray(rawChoices) ? rawChoices.map(clean) : [];
    const duration = field(data, 'duration');
    if (!rooms.includes(room)) return reply({ ok: false, error: 'Salle inconnue.' });
    if (polls.get(room)?.open) return reply({ ok: false, error: 'Un sondage est déjà ouvert.' });
    if (!question || choices.length < 2 || choices.length > 4 ||
      choices.some(choice => !choice) || new Set(choices).size !== choices.length) {
      return reply({ ok: false, error: 'Saisissez une question et 2 à 4 choix distincts.' });
    }
    if (duration !== undefined && (typeof duration !== 'number' ||
      !Number.isInteger(duration) || duration < 1 || duration > 86400)) {
      return reply({ ok: false, error: 'Durée invalide (1 à 86400 secondes).' });
    }
    const endsAt = typeof duration === 'number' ? Date.now() + duration * 1000 : null;
    const previous = polls.get(room);
    if (previous) votes.delete(previous.id);
    const poll = { id: nextId++, room, question, choices, open: true, endsAt };
    polls.set(room, poll);
    votes.set(poll.id, new Map());
    if (endsAt !== null) timers.set(room, setTimeout(() => closePoll(room), endsAt - Date.now()));
    reply({ ok: true, pollId: poll.id });
    publish(room);
  });

  socket.on('sondage:clore', (value: unknown, reply: Reply) => {
    if (typeof reply !== 'function') return;
    if (!closePoll(clean(value))) return reply({ ok: false, error: 'Aucun sondage ouvert dans cette salle.' });
    reply({ ok: true });
  });

  socket.on('participant:message', (data: unknown, reply: Reply) => {
    if (typeof reply !== 'function') return;
    const room = clean(field(data, 'room'));
    const pseudo = clean(field(data, 'pseudo'));
    const message = clean(field(data, 'message'));
    const id = online.get(pseudo);
    const recipient = id ? participants.sockets.get(id) : undefined;
    if (!message || !recipient || sessions.get(pseudo)?.room !== room) {
      return reply({ ok: false, error: 'Vérifiez le message et le destinataire.' });
    }
    recipient.emit('participant:message', { message });
    reply({ ok: true });
  });
});

server.listen(3001);
