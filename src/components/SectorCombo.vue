<script setup>
import { computed, ref } from 'vue';
import {
  ComboboxRoot,
  ComboboxAnchor,
  ComboboxInput,
  ComboboxPortal,
  ComboboxContent,
  ComboboxTrigger,
  ComboboxItem,
  ComboboxItemIndicator,
} from 'reka-ui';
import { icon } from '../lib/icons.js';

const props = defineProps({
  options: Array,
  label: String,
  clearLabel: String,
  emptyLabel: String,
  placeholder: String,
});
const sector = defineModel({ required: true });
const open = ref(false);
const term = ref('');
const selected = computed(() => props.options.find((item) => item.value === sector.value)?.label);
const matches = computed(() =>
  props.options.filter((item) => item.label.toLowerCase().includes(term.value.trim().toLowerCase())),
);

function setOpen(value) {
  open.value = value;
  if (!value) {
    term.value = '';
  }
}

function clear() {
  sector.value = 'all';
  setOpen(false);
}
</script>

<template>
  <div class="sector-filter flex items-center gap-2">
    <label for="sector">{{ label }}</label>
    <ComboboxRoot
      class="sector-root"
      v-model="sector"
      :open="open"
      @update:open="setOpen"
      open-on-click
      open-on-focus
      ignore-filter
      :reset-search-term-on-blur="false"
      :reset-search-term-on-select="false"
    >
      <ComboboxAnchor class="combo-anchor">
        <ComboboxInput
          id="sector"
          type="text"
          :model-value="open ? term : selected"
          @update:model-value="term = $event"
          :placeholder="placeholder"
          autocomplete="off"
          spellcheck="false"
        />
        <button
          v-if="sector !== 'all' || term"
          type="button"
          id="clear-sector"
          :aria-label="clearLabel"
          @mousedown.prevent
          @click="clear"
          v-html="icon('x', { size: 15 })"
        ></button>
        <ComboboxTrigger :aria-label="label">
          <span class="flex" v-html="icon('chevron-down', { size: 16 })"></span>
        </ComboboxTrigger>
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent class="combo-menu sector-menu" position="popper" :side-offset="5" :collision-padding="8">
          <div v-if="!matches.length" class="combo-empty" role="status">{{ emptyLabel }}</div>
          <ComboboxItem v-for="item in matches" :key="item.value" :value="item.value" class="combo-option">
            {{ item.label }}
            <ComboboxItemIndicator class="sector-check">✓</ComboboxItemIndicator>
          </ComboboxItem>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
  </div>
</template>
<style>
.sector-filter {
  min-width: 0;
  font-size: var(--fs-sm);
  color: var(--ink-2);
}
.sector-root {
  width: 206px;
  min-width: 0;
}
#sector {
  width: 100%;
  padding: 0 30px 0 10px;
  border-radius: 7px;
  text-overflow: ellipsis;
}
#sector:has(+ #clear-sector) {
  padding-right: 56px;
}
.sector-menu {
  width: max(252px, var(--reka-combobox-trigger-width));
}
.sector-check {
  margin-left: auto;
}
@media (max-width: 719px) {
  .sector-root {
    flex: 1;
  }
}
</style>
