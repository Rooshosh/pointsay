<script>
  import Card from './Card.svelte';

  let count = $state(0);
  const dishes = [{ name: 'Soup', price: 90 }, { name: 'Fish', price: 180 }];
</script>

<main>
  <h1>Menu today</h1>
  <button class="add" onclick={() => count++}>Ordered {count}</button>
  {#each dishes as dish}
    <Card title={dish.name}>
      <p class="price">{dish.price} kr</p>
    </Card>
  {/each}
</main>
