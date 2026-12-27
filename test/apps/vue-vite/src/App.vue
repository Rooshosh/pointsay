<script setup>
import { ref } from 'vue';
import Card from './Card.vue';

const count = ref(0);
const dishes = [{ name: 'Soup', price: 90 }, { name: 'Fish', price: 180 }];
</script>

<template>
  <main>
    <h1>Menu today</h1>
    <button class="add" @click="count++">Ordered {{ count }}</button>
    <Card v-for="dish in dishes" :key="dish.name" :title="dish.name">
      <p class="price">{{ dish.price }} kr</p>
    </Card>
  </main>
</template>
