<script setup>
import { computed, ref } from 'vue';
import { io } from 'socket.io-client';
import Resultats from './Resultats.vue';

const token = ref('');
const connected = ref(false);
const states = ref([]);
const room = ref('');
const question = ref('');
const choices = ref(['', '', '', '']);
const duration = ref('');
const recipient = ref('');
const message = ref('');
const notice = ref('');
const error = ref('');
const current = computed(() => states.value.find(state => state.room === room.value));
const socket = io('/animateur', { autoConnect: false, transports: ['websocket'] });

socket.on('connect', () => {
  connected.value = true;
  error.value = '';
  notice.value = '';
});
socket.on('connect_error', cause => { error.value = cause.message; });
socket.on('disconnect', () => {
  connected.value = false;
  notice.value = 'Connexion interrompue.';
});
socket.on('animateur:etat', data => {
  states.value = data;
  if (!room.value) room.value = data[0].room;
});
socket.on('salle:etat', state => {
  states.value = states.value.map(item => item.room === state.room ? state : item);
  if (state.room === room.value && !state.members.includes(recipient.value)) recipient.value = '';
});

function login() {
  error.value = '';
  socket.auth = { token: token.value };
  socket.connect();
}

function send(event, data, success, after) {
  error.value = '';
  notice.value = '';
  socket.timeout(4000).emit(event, data, (timeout, answer) => {
    if (timeout || !answer.ok) {
      error.value = timeout ? 'Le serveur ne répond pas.' : answer.error;
      return;
    }
    notice.value = success;
    after?.();
  });
}

function openPoll() {
  send('sondage:ouvrir', {
    room: room.value,
    question: question.value,
    choices: choices.value.map(choice => choice.trim()).filter(Boolean),
    duration: duration.value === '' ? undefined : Number(duration.value)
  }, 'Sondage ouvert.', () => {
    question.value = '';
    choices.value = ['', '', '', ''];
    duration.value = '';
  });
}

function sendMessage() {
  send('participant:message', { room: room.value, pseudo: recipient.value, message: message.value },
    'Message envoyé.', () => { message.value = ''; });
}
</script>

<template>
  <h2>Espace animateur</h2>
  <form v-if="!connected" @submit.prevent="login">
    <label>Token <input v-model="token" type="password"></label>
    <button>Se connecter</button>
  </form>
  <template v-else>
    <p><button class="secondary" @click="socket.disconnect()">Se déconnecter</button></p>
    <section v-if="current">
      <h2>Gérer une salle</h2>
      <label>Salle
        <select v-model="room" @change="recipient = ''">
          <option v-for="state in states" :key="state.room">{{ state.room }}</option>
        </select>
      </label>
      <form v-if="!current.poll?.open" @submit.prevent="openPoll">
        <label>Question <input v-model="question" required></label>
        <label v-for="(_, index) in choices" :key="index">
          Choix {{ index + 1 }}
          <input v-model="choices[index]" :required="index < 2">
        </label>
        <label>Durée en secondes (facultative) <input v-model="duration" type="number" min="1" max="86400"></label>
        <button>Ouvrir le sondage</button>
      </form>
      <p v-else>
        <button @click="send('sondage:clore', room, 'Sondage clos.')">Clore le sondage</button>
      </p>
      <form v-if="current.members.length" @submit.prevent="sendMessage">
        <h3>Message privé</h3>
        <label>Participant
          <select v-model="recipient" required>
            <option disabled value="">Choisir un participant</option>
            <option v-for="name in current.members" :key="name">{{ name }}</option>
          </select>
        </label>
        <label>Message <input v-model="message" required></label>
        <button>Envoyer</button>
      </form>
    </section>
    <section v-for="state in states" :key="state.room">
      <h2>{{ state.room }}</h2>
      <p>{{ state.members.length }} présent(s) · {{ state.votedPresent }} ont voté</p>
      <Resultats :etat="state" />
    </section>
  </template>
  <p v-if="notice" class="feedback" role="status">{{ notice }}</p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
</template>
