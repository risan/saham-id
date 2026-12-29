<script setup>
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
  ComboboxVirtualizer,
} from 'reka-ui';
import { icon } from '../lib/icons.js';

defineProps({
  stocks: Array,
  labels: Object,
  // Whether the page focuses this field when the reader presses "/".
  hasShortcut: Boolean,
});
const query = defineModel('query', { required: true });
const stock = defineModel('stock', { required: true });

function search(text) {
  stock.value = '';
  query.value = text;
}

function choose(item) {
  query.value = '';
  stock.value = item.code;
}

// The list draws only the rows in view, so it must know their height: --option-h in global.css.
const rowHeight = () => (matchMedia('(pointer: coarse)').matches ? 40 : 30);
</script>

<template>
  <ComboboxRoot
    class="stock-search"
    :model-value="stocks.find((item) => item.code === stock) ?? null"
    by="code"
    @update:model-value="choose"
    ignore-filter
    open-on-click
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    :reset-model-value-on-clear="false"
  >
    <ComboboxAnchor class="combo-anchor">
      <span class="lens" v-html="icon('search', { size: 16 })"></span>
      <ComboboxInput
        id="q"
        class="combo-search"
        type="text"
        :aria-label="labels.search"
        :placeholder="labels.placeholder"
        :model-value="stock || query"
        @update:model-value="search"
        autocomplete="off"
        spellcheck="false"
      />
      <button
        v-if="query || stock"
        type="button"
        id="clear-search"
        class="combo-clear"
        :aria-label="labels.clearSearch"
        @mousedown.prevent
        @click="search('')"
        v-html="icon('x', { size: 15 })"
      ></button>
      <kbd v-if="hasShortcut" aria-hidden="true">/</kbd>
      <ComboboxTrigger v-else :aria-label="labels.search">
        <span class="flex" v-html="icon('chevron-down', { size: 16 })"></span>
      </ComboboxTrigger>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        class="combo-menu stock-menu"
        :aria-label="labels.search"
        position="popper"
        :side-offset="5"
        :collision-padding="8"
      >
        <div v-if="!stocks.length" class="combo-empty" role="status">{{ labels.empty }}</div>
        <ComboboxVirtualizer
          v-else
          v-slot="{ option }"
          :options="stocks"
          :estimate-size="rowHeight"
          :text-content="(item) => item.code"
        >
          <ComboboxItem class="combo-option stock-option" :value="option" :text-value="option.code">
            <strong class="mono">{{ option.code }}</strong>
            <span v-if="option.name !== option.code" class="stock-name">{{ option.name }}</span>
            <span class="stock-sector muted">{{ option.sector }}</span>
            <span v-if="option.code === stock" aria-hidden="true">✓</span>
          </ComboboxItem>
        </ComboboxVirtualizer>
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>

<style>
.stock-search {
  min-width: 0;
}
.stock-menu {
  width: var(--reka-combobox-trigger-width);
}
.stock-menu [data-reka-virtualizer] {
  flex: none;
}
.stock-option {
  width: 100%;
  height: var(--option-h);
}
.stock-option strong {
  color: var(--accent);
  min-width: 5ch;
}
.stock-option .stock-name,
.stock-option .stock-sector {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stock-option .stock-sector {
  font-size: var(--fs-xs);
  max-width: 40%;
  margin-left: auto;
}
@media (max-width: 719px) {
  .stock-option .stock-name + .stock-sector {
    display: none;
  }
}
</style>
