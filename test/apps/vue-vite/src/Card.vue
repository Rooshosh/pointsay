<script setup>
defineProps({ title: String });
</script>

<template>
  <section class="card" style="border: 1px solid; padding: 20px">
    <h2>{{ title }}</h2>
    <slot />
  </section>
</template>
