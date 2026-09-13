<script setup>
import AugnovoChat from './AugnovoChat.vue';
</script>

<template>
  <header style="background:#1a1a2e;color:white;padding:20px 40px;">
    <h1>YourCompany</h1>
  </header>

  <main style="max-width:800px;margin:80px auto;text-align:center;padding:0 20px;font-family:system-ui,sans-serif">
    <h2 style="font-size:42px;font-weight:800;margin-bottom:16px">Welcome to our platform</h2>
    <p style="font-size:18px;color:#666">This Vue demo shows how to embed an Augnovo chatbot.</p>
  </main>

  <!-- ── Augnovo chat widget ── -->
  <AugnovoChat
    loader-url="https://YOUR-BOT.chat.augnovo.com/loader.js"
    api-key="YOUR_API_KEY"
  />
</template>
