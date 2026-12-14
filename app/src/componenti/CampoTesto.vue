<script setup lang="ts">
import { computed, useId } from 'vue';

const props = withDefaults(
  defineProps<{
    etichetta: string;
    modelValue: string;
    tipo?: string;
    aiuto?: string;
    errore?: string | null;
    facoltativo?: string;
    autocomplete?: string;
    inputmode?: 'text' | 'numeric' | 'decimal' | 'email' | 'search';
    maxlength?: number;
    placeholder?: string;
    spellcheck?: boolean;
  }>(),
  { tipo: 'text', aiuto: '', errore: null, facoltativo: '', autocomplete: 'off', inputmode: 'text', maxlength: undefined, placeholder: '', spellcheck: false },
);
const emit = defineEmits<{ 'update:modelValue': [valore: string] }>();
const id = useId();
const descrizione = computed(() => [props.aiuto ? `${id}-aiuto` : '', props.errore ? `${id}-errore` : ''].filter(Boolean).join(' ') || undefined);
</script>

<template>
  <div class="ht-campo" :class="{ 'ht-campo--errore': errore }">
    <label class="ht-campo__etichetta" :for="id">
      {{ etichetta }}<span v-if="facoltativo" class="ht-campo__facoltativo"> ({{ facoltativo }})</span>
    </label>
    <input
      :id="id"
      class="ht-campo__input"
      :type="tipo"
      :value="modelValue"
      :autocomplete="autocomplete"
      :inputmode="inputmode"
      :maxlength="maxlength"
      :placeholder="placeholder"
      :spellcheck="spellcheck"
      :aria-invalid="errore ? 'true' : undefined"
      :aria-describedby="descrizione"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <p v-if="aiuto" :id="`${id}-aiuto`" class="ht-campo__aiuto">{{ aiuto }}</p>
    <p v-if="errore" :id="`${id}-errore`" class="ht-campo__errore">{{ errore }}</p>
  </div>
</template>
