import { useState } from 'preact/hooks';
import { CODE_LENGTH, cleanCode, showCode } from '../net/secret.ts';
import { Mark } from '../ui/icons.tsx';
import { vault } from '../ui/socket.ts';

export function Join({ code, web, notice, error, online, onJoin }: { code: string; web: boolean; notice: string; error: string; online: boolean; onJoin: (code: string, name: string) => void }) {
  const [digits, setDigits] = useState(code);
  const [name, setName] = useState(vault.get('pereval.name') ?? '');
  const ready = digits.length === (web ? CODE_LENGTH : 4) && name.trim().length > 0 && online;
  return (
    <form
      class="join"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        vault.set('pereval.name', name.trim());
        onJoin(digits, name);
      }}
    >
      <div class="wordmark">
        <Mark class="mark" />
        <h1>Перевал</h1>
      </div>
      <div class="join-box">
        {!code && (
          <label>
            Код с экрана телевизора
            {web ? (
              <input
                class="join-code long"
                autoComplete="off"
                autoCapitalize="characters"
                spellcheck={false}
                value={showCode(digits)}
                onInput={(e) => {
                  const next = cleanCode(e.currentTarget.value);
                  setDigits(next);
                  e.currentTarget.value = showCode(next);
                }}
                placeholder="0000 0000"
              />
            ) : (
              <input class="join-code" inputMode="numeric" autoComplete="off" maxLength={4} value={digits} onInput={(e) => setDigits(e.currentTarget.value.replace(/\D/g, '').slice(0, 4))} placeholder="0000" />
            )}
          </label>
        )}
        <label>
          Как вас зовут
          <input value={name} maxLength={14} autoComplete="nickname" enterKeyHint="go" onInput={(e) => setName(e.currentTarget.value)} placeholder="Имя для игры" />
        </label>
        {error && (
          <p class="join-error" role="alert">
            {error}
          </p>
        )}
        <button class="btn" disabled={!ready}>
          {online ? 'Войти в игру' : 'Соединяемся'}
        </button>
        {notice ? <p class="join-note">{notice}</p> : code && <p class="join-note">Партия {showCode(code)}</p>}
      </div>
    </form>
  );
}
