<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = defineProps(['etat']);
const now = ref(Date.now());
let timer;
onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 250); });
onUnmounted(() => clearInterval(timer));

const poll = computed(() => props.etat.poll);
const total = computed(() => props.etat.results.reduce((sum, item) => sum + item.count, 0));
const seconds = computed(() => Math.max(0, Math.ceil((poll.value.endsAt - now.value) / 1000)));
</script>

<template>
  <p v-if="!poll">Aucun sondage.</p>
  <template v-else>
    <h3>{{ poll.question }}</h3>
    <p v-if="!poll.open">Sondage clos · Résultats finaux</p>
    <p v-else-if="poll.endsAt !== null">Temps restant : {{ seconds }} s</p>
    <slot />
    <ul class="results">
      <li v-for="{ choice, count } in etat.results" :key="choice">
        <span>{{ choice }}</span><strong>{{ count }}</strong>
        <progress :value="count" :max="total || 1" :aria-label="choice"></progress>
      </li>
    </ul>
    <p>{{ total }} vote(s)</p>
  </template>
</template>
