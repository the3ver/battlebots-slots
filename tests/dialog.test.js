import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    showConfirm,
    openModalDialog,
    closeModalDialog,
    isDialogOpen,
    resetDialogs,
} from '../js/ui/dialog.js';
import { showToast, hideToast } from '../js/ui/toast.js';

function createFakeDOM() {
    const docListeners = new Map();

    class FakeElement {
        constructor(tagName) {
            this.tagName = tagName.toUpperCase();
            this.id = '';
            this.className = '';
            this.dataset = {};
            this.children = [];
            this.parentElement = null;
            this.attributes = new Map();
            this.listeners = new Map();
            this.disabled = false;
            this._textContent = '';
            this.classList = {
                add: (...cls) => {
                    const set = new Set(this.className.split(/\s+/).filter(Boolean));
                    cls.forEach((c) => set.add(c));
                    this.className = [...set].join(' ');
                },
                remove: (...cls) => {
                    const set = new Set(this.className.split(/\s+/).filter(Boolean));
                    cls.forEach((c) => set.delete(c));
                    this.className = [...set].join(' ');
                },
                contains: (c) => this.className.split(/\s+/).includes(c),
            };
        }

        get textContent() {
            return this._textContent;
        }

        set textContent(val) {
            this._textContent = String(val);
        }

        setAttribute(name, value) {
            this.attributes.set(name, String(value));
            if (name === 'id') this.id = String(value);
        }

        getAttribute(name) {
            return this.attributes.get(name) ?? null;
        }

        hasAttribute(name) {
            return this.attributes.has(name);
        }

        appendChild(child) {
            child.parentElement = this;
            this.children.push(child);
            return child;
        }

        remove() {
            if (this.parentElement) {
                const idx = this.parentElement.children.indexOf(this);
                if (idx !== -1) this.parentElement.children.splice(idx, 1);
                this.parentElement = null;
            }
        }

        contains(node) {
            if (node === this) return true;
            return this.children.some((c) => c.contains(node));
        }

        addEventListener(type, fn) {
            if (!this.listeners.has(type)) this.listeners.set(type, new Set());
            this.listeners.get(type).add(fn);
        }

        removeEventListener(type, fn) {
            this.listeners.get(type)?.delete(fn);
        }

        click() {
            const event = { target: this, preventDefault() {}, stopPropagation() {} };
            for (const fn of [...(this.listeners.get('click') || [])]) {
                fn(event);
            }
        }

        focus() {
            doc.activeElement = this;
        }

        _allDescendants() {
            const out = [];
            for (const child of this.children) {
                out.push(child, ...child._allDescendants());
            }
            return out;
        }

        querySelectorAll(selector) {
            const all = this._allDescendants();
            if (selector.includes('button')) {
                return all.filter((el) => el.tagName === 'BUTTON' && !el.disabled);
            }
            return all.filter((el) => el.getAttribute('role') === 'dialog' || el.classList.contains('card'));
        }

        querySelector(selector) {
            return this.querySelectorAll(selector)[0] || null;
        }
    }

    const body = new FakeElement('body');
    const byId = new Map();

    const doc = {
        body,
        activeElement: body,
        createElement: (tag) => new FakeElement(tag),
        getElementById: (id) => {
            if (byId.has(id)) return byId.get(id);
            return body._allDescendants().find((el) => el.id === id) || null;
        },
        contains: (node) => node === body || body.contains(node),
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, new Set());
            docListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            docListeners.get(type)?.delete(fn);
        },
        dispatchKeydown(key, extra = {}) {
            let prevented = false;
            const event = {
                key,
                shiftKey: Boolean(extra.shiftKey),
                preventDefault() { prevented = true; },
                stopPropagation() {},
            };
            for (const fn of [...(docListeners.get('keydown') || [])]) {
                fn(event);
            }
            return prevented;
        },
        registerById(el) {
            byId.set(el.id, el);
        },
    };

    return { doc, FakeElement };
}

describe('Custom Dialog Module (js/ui/dialog.js)', () => {
    let originalDocument;
    let fake;

    beforeEach(() => {
        originalDocument = globalThis.document;
        fake = createFakeDOM();
        globalThis.document = fake.doc;
    });

    afterEach(() => {
        resetDialogs();
        hideToast();
        globalThis.document = originalDocument;
    });

    it('renders showConfirm text via textContent (no HTML injection), sets ARIA, and resolves once on double click', async () => {
        const trigger = fake.doc.createElement('button');
        fake.doc.body.appendChild(trigger);
        trigger.focus();

        const xss = '<img src=x onerror=alert(1)>';
        const promise = showConfirm({ title: 'Hinweis', message: xss, confirmText: 'Verstanden' });

        expect(isDialogOpen()).toBe(true);
        const backdrop = fake.doc.body.children[fake.doc.body.children.length - 1];
        const panel = backdrop.children[0];
        expect(panel.getAttribute('role')).toBe('dialog');
        expect(panel.getAttribute('aria-modal')).toBe('true');
        expect(panel.getAttribute('aria-labelledby')).toBeTruthy();
        expect(panel.getAttribute('aria-describedby')).toBeTruthy();

        const bodyEl = panel.children[1];
        expect(bodyEl.textContent).toBe(xss);

        const confirmBtn = panel.querySelectorAll('button')[0];
        expect(fake.doc.activeElement).toBe(confirmBtn);
        expect(confirmBtn.className).toContain('dialog-btn');

        // Double click resolves cleanly once
        confirmBtn.click();
        confirmBtn.click();
        await expect(promise).resolves.toBe(true);

        expect(isDialogOpen()).toBe(false);
        expect(fake.doc.activeElement).toBe(trigger);
    });

    it('showConfirm resolves true on confirm and false on cancel or Escape, trapping Tab focus', async () => {
        const trigger = fake.doc.createElement('button');
        fake.doc.body.appendChild(trigger);
        trigger.focus();

        const p1 = showConfirm({
            title: 'Verkaufen?',
            message: 'Wirklich verkaufen?',
            confirmText: 'Verkaufen',
            cancelText: 'Abbrechen',
        });

        const backdrop = fake.doc.body.children[fake.doc.body.children.length - 1];
        const panel = backdrop.children[0];
        const [confirmBtn, cancelBtn] = panel.querySelectorAll('button');

        expect(fake.doc.activeElement).toBe(confirmBtn);

        // Shift+Tab on first button wraps to last button
        fake.doc.dispatchKeydown('Tab', { shiftKey: true });
        expect(fake.doc.activeElement).toBe(cancelBtn);

        // Tab on last button wraps to first button
        fake.doc.dispatchKeydown('Tab', { shiftKey: false });
        expect(fake.doc.activeElement).toBe(confirmBtn);

        // Escape cancels
        fake.doc.dispatchKeydown('Escape');
        await expect(p1).resolves.toBe(false);
        expect(isDialogOpen()).toBe(false);
        expect(fake.doc.activeElement).toBe(trigger);

        // Confirm via Enter when panel has focus
        const p2 = showConfirm({ title: 'Kämpfen?', message: 'Bereit?' });
        const backdrop2 = fake.doc.body.children[fake.doc.body.children.length - 1];
        backdrop2.children[0].focus();
        fake.doc.dispatchKeydown('Enter');
        await expect(p2).resolves.toBe(true);
    });

    it('supports shared openModalDialog/closeModalDialog for existing modals', () => {
        const backdrop = fake.doc.createElement('div');
        backdrop.classList.add('hidden');
        const panel = fake.doc.createElement('div');
        panel.classList.add('card');
        const btn = fake.doc.createElement('button');
        panel.appendChild(btn);
        backdrop.appendChild(panel);
        fake.doc.body.appendChild(backdrop);

        const onCancel = vi.fn(() => closeModalDialog(backdrop));
        openModalDialog(backdrop, { onCancel, initialFocus: btn });

        expect(isDialogOpen()).toBe(true);
        expect(backdrop.classList.contains('hidden')).toBe(false);
        expect(panel.getAttribute('role')).toBe('dialog');
        expect(panel.getAttribute('aria-modal')).toBe('true');

        fake.doc.dispatchKeydown('Escape');
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(isDialogOpen()).toBe(false);
        expect(backdrop.classList.contains('hidden')).toBe(true);
    });

    it('removes previous backdrop click listener when reopening the same backdrop', () => {
        const backdrop = fake.doc.createElement('div');
        backdrop.classList.add('hidden');
        const panel = fake.doc.createElement('div');
        panel.classList.add('card');
        const btn = fake.doc.createElement('button');
        panel.appendChild(btn);
        backdrop.appendChild(panel);
        fake.doc.body.appendChild(backdrop);

        const onCancel = vi.fn();
        openModalDialog(backdrop, { onCancel, initialFocus: btn });
        openModalDialog(backdrop, { onCancel, initialFocus: btn });

        backdrop.click();
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('showToast sets textContent, tone, aria-live, and auto-hides', () => {
        vi.useFakeTimers();
        try {
            const toast = fake.doc.createElement('div');
            toast.id = 'toast';
            toast.classList.add('hidden');
            const msg = fake.doc.createElement('p');
            msg.id = 'toast-message';
            toast.appendChild(msg);
            fake.doc.body.appendChild(toast);

            showToast('<b>Speicher voll</b>', { tone: 'error', duration: 2000 });
            expect(toast.classList.contains('hidden')).toBe(false);
            expect(toast.dataset.toastTone).toBe('error');
            expect(toast.getAttribute('role')).toBe('alert');
            expect(msg.textContent).toBe('<b>Speicher voll</b>');

            vi.advanceTimersByTime(2000);
            expect(toast.classList.contains('hidden')).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });
});
