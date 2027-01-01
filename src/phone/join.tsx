import { useState } from 'preact/hooks';
import { Mark } from '../ui/icons.tsx';
import { vault } from '../ui/socket.ts';

export function Join({ code, error, online, onJoin }: { code: string; error: string; online: boolean; onJoin: (code: string, name: string) => void }) {
  const [digits, setDigits] = useState(code);
  const [name, setName] = useState(vault.get('pereval.name') ?? '');
  const ready = digits.length === 4 && name.trim().length > 0 && online;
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
            <input class="join-code" inputMode="numeric" autoComplete="off" maxLength={4} value={digits} onInput={(e) => setDigits(e.currentTarget.value.replace(/\D/g, '').slice(0, 4))} placeholder="0000" />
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
        {code && <p class="join-note">Партия {code}</p>}
      </div>
    </form>
  );
}
