<script setup>
import { computed, ref } from 'vue';
import { io } from 'socket.io-client';
import Resultats from './Resultats.vue';

const pseudo = ref(sessionStorage.getItem('pseudo') ?? '');
const connected = ref(false);
const etat = ref(null);
const room = ref(null);
const rooms = ref([]);
const vote = ref(null);
const pending = ref(false);
const notice = ref('');
const error = ref('');
const message = ref('');
const selected = computed(() => etat.value?.poll?.id === vote.value?.pollId ? vote.value?.choice : null);
const socket = io({ auth: {}, autoConnect: false, transports: ['websocket'] });
let retry;

function login() {
  clearTimeout(retry);
  error.value = '';
  const name = pseudo.value.trim();
  const key = sessionStorage.getItem('pseudo') === name ? sessionStorage.getItem('key') : null;
  socket.auth = { pseudo: name, key };
  socket.connect();
}

function logout() {
  clearTimeout(retry);
  socket.disconnect();
  sessionStorage.removeItem('pseudo');
  sessionStorage.removeItem('key');
  socket.auth = {};
  room.value = null;
  etat.value = null;
  vote.value = null;
  message.value = '';
  notice.value = '';
  error.value = '';
}

socket.on('connect', () => {
  connected.value = true;
  error.value = '';
  notice.value = '';
});

socket.on('connect_error', cause => {
  error.value = cause.message;
  if (socket.auth.key && cause.message === 'Ce pseudo est déjà pris.') {
    retry = setTimeout(() => socket.connect(), 1500);
  }
});

socket.on('disconnect', () => {
  connected.value = false;
  etat.value = null;
  pending.value = false;
  notice.value = 'Connexion interrompue.';
});

socket.on('participant:session', data => {
  sessionStorage.setItem('pseudo', socket.auth.pseudo);
  sessionStorage.setItem('key', data.key);
  socket.auth.key = data.key;
  if (room.value !== data.room) etat.value = null;
  room.value = data.room;
  rooms.value = data.rooms;
  vote.value = data.vote;
});

socket.on('salle:etat', state => {
  if (state.room === room.value) etat.value = state;
});

socket.on('participant:message', data => { message.value = data.message; });

function join(target) {
  error.value = '';
  notice.value = '';
  socket.timeout(4000).emit('salle:rejoindre', target, (timeout, answer) => {
    if (timeout || !answer.ok) error.value = timeout ? 'Le serveur ne répond pas.' : answer.error;
  });
}

function sendVote(choice) {
  error.value = '';
  notice.value = '';
  pending.value = true;
  const pollId = etat.value.poll.id;
  socket.timeout(4000).emit('sondage:voter', { pollId, choice }, (timeout, answer) => {
    pending.value = false;
    if (timeout || !answer.ok) {
      error.value = timeout ? 'Le serveur ne répond pas.' : answer.error;
      return;
    }
    vote.value = { pollId, choice };
    notice.value = 'Vote accepté.';
  });
}

if (pseudo.value) login();
</script>

<template>
  <h2>Espace participant</h2>
  <form v-if="!connected" @submit.prevent="login">
    <label>Pseudo <input v-model="pseudo" maxlength="30" autocomplete="nickname"></label>
    <button>Se connecter</button>
    <button v-if="socket.auth.key" type="button" class="secondary" @click="logout">Oublier la session</button>
  </form>
  <template v-else>
    <div class="row">
      <strong>{{ socket.auth.pseudo }}</strong>
      <button class="secondary" @click="logout">Se déconnecter</button>
    </div>
    <div class="row">
      <button v-for="name in rooms" :key="name" :disabled="pending || name === room" @click="join(name)">
        {{ name }}
      </button>
    </div>
    <p v-if="!room">Choisis une salle pour participer.</p>
    <p v-if="message" class="feedback" role="status">Message de l’animateur : {{ message }}</p>
    <section v-if="etat">
      <h2>{{ etat.room }}</h2>
      <p>Présents : {{ etat.members.join(', ') }}</p>
      <Resultats :etat="etat">
        <p v-if="selected">Ton vote : <strong>{{ selected }}</strong></p>
        <div v-else-if="etat.poll.open" class="row">
          <button v-for="choice in etat.poll.choices" :key="choice" :disabled="pending" @click="sendVote(choice)">
            {{ choice }}
          </button>
        </div>
      </Resultats>
    </section>
  </template>
  <p v-if="notice" role="status">{{ notice }}</p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
</template>
