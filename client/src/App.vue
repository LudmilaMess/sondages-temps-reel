<script setup>
import Participant from './Participant.vue';
import Animateur from './Animateur.vue';

const admin = location.pathname === '/animateur';
</script>

<template>
  <header>
    <h1>Sondages du salon</h1>
    <nav>
      <a href="/" :aria-current="admin ? undefined : 'page'">Participant</a>
      <a href="/animateur" :aria-current="admin ? 'page' : undefined">Animateur</a>
    </nav>
  </header>
  <main>
    <Animateur v-if="admin" />
    <Participant v-else />
  </main>
</template>
