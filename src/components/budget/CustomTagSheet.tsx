'use client';

import { useState } from 'react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useCategories } from '@/hooks/useCategories';

const EMOJI_CHOICES = ['☕', '🛒', '🏠', '🎮', '🚕', '🍽️', '💪', '🎁', '📱', '⚡', '🐾', '👕'];
const COLOR_CHOICES = ['#f97316', '#3b82f6', '#22c55e', '#a855f7', '#ec4899', '#eab308', '#06b6d4', '#ef4444'];

export function CustomTagSheet({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (tagId: string) => void;
}) {
  const { createCategory } = useCategories();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('☕');
  const [color, setColor] = useState('#f97316');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const created = await createCategory({ name, emoji, color });
      setName('');
      onCreated?.(created.id);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create tag');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Create Custom Tag">
      <form onSubmit={handleSave} className="px-5 py-4 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shrink-0"
            style={{ background: `${color}22`, border: `2px solid ${color}` }}
          >
            {emoji}
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tag name (e.g., Coffee, Metro, Rent)"
            maxLength={30}
            required
            className="flex-1 h-12 bg-[#1a1a24] border border-[#1f1f2e] rounded-2xl px-4 text-white placeholder:text-[#4b5563] outline-none focus:border-[#f97316]"
          />
        </div>

        <div>
          <p className="text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-2">Icon</p>
          <div className="grid grid-cols-6 gap-2">
            {EMOJI_CHOICES.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmoji(em)}
                className={`h-11 rounded-xl text-xl flex items-center justify-center border transition-colors ${
                  emoji === em
                    ? 'bg-[#f97316]/20 border-[#f97316]'
                    : 'bg-[#1a1a24] border-[#1f1f2e]'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-2">Color</p>
          <div className="flex gap-2.5 flex-wrap">
            {COLOR_CHOICES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                className="w-9 h-9 rounded-full flex items-center justify-center transition-transform active:scale-90"
                style={{
                  background: c,
                  outline: color === c ? '2px solid #ffffff' : 'none',
                  outlineOffset: '2px',
                }}
              />
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-[#ef4444]">{error}</p>}

        <button
          type="submit"
          disabled={!name.trim() || saving}
          className="h-12 rounded-2xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-bold disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save Tag'}
        </button>
      </form>
    </BottomSheet>
  );
}
