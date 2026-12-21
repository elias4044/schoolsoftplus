import { useEffect, useRef, useState } from 'react';

import type { WidgetProps } from '@/lib/spaces/model';
import { Input } from '@/components/ui/input';

import { DateField, Meter, Reveal } from './Controls';
import { Action, Choice, row, useDeadlines } from './ToolControls';

function useNow() {
  const [now, set] = useState(0);
  useEffect(() => {
    const tick = () => set(Date.now());
    const id = setInterval(tick, 1000);
    tick();
    return () => clearInterval(id);
  }, []);
  return now;
}
function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
function useAlerts() {
  const [notify, set] = useState(false);
  const [error, warn] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const [sound, tone] = useState(false);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    []
  );
  async function permission() {
    if (notify) {
      set(false);
      return;
    }
    try {
      if ((await Notification.requestPermission()) === 'granted') {
        set(true);
        warn('');
        return;
      }
    } catch {}
    warn('Notifications unavailable or blocked.');
  }
  async function enableSound() {
    if (sound) {
      tone(false);
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      tone(true);
      warn('');
    } catch {
      warn('Sound unavailable.');
    }
  }
  function alertUser(message: string) {
    try {
      if (sound && audio.current) {
        const ctx = audio.current;
        const osc = ctx.createOscillator(),
          gain = ctx.createGain();
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.7);
      }
      if (notify && Notification.permission === 'granted') new Notification(message);
    } catch {
      warn('Browser could not deliver this alert.');
    }
  }
  return {
    alertUser,
    controls: (
      <Reveal title={<> Alerts while open</>}>
        <div className={row}>
          <Action aria-pressed={notify} onClick={permission}>
            Notifications {notify ? 'on' : 'off'}
          </Action>
          <Action aria-pressed={sound} onClick={enableSound}>
            Sound {sound ? 'on' : 'off'}
          </Action>
          <span role="status">{error}</span>
        </div>
      </Reveal>
    ),
  };
}

export function Timer({ card, update, readOnly }: WidgetProps) {
  const data = card.data ?? {};
  const now = useNow();
  const { alertUser, controls } = useAlerts();
  const end = Number(data.end || 0);
  const pomodoro = data.mode !== 'Countdown';
  const rest = pomodoro && !!data.rest;
  const work = Number(data.work || 25),
    pause = Number(data.break || 5);
  const duration = (rest ? pause : work) * 60;
  const left = end
    ? Math.max(0, Math.ceil((end - (now || end - duration * 1000)) / 1000))
    : Number(data.left ?? duration);
  function patch(next: Record<string, unknown>) {
    update({ data: { ...data, ...next } });
  }
  const fired = useRef(0);
  useEffect(() => {
    if (end && now >= end && fired.current !== end) {
      fired.current = end;
      if (now - end < 60000) alertUser(rest ? 'Break complete' : 'Focus complete');
    }
  }, [now, end, rest, alertUser]);
  const finished = !!end && !left;
  return (
    <>
      <div className="bg-brand-dim rounded-xl p-3 text-center">
        <div role="status">
          {rest ? 'Break' : 'Focus'}
          {finished ? ' complete' : ''}
        </div>
        <strong className="text-4xl tabular-nums">{clock(left)}</strong>
        <Meter className="accent-brand block w-full" max={duration} value={left} />
      </div>
      {!readOnly && (
        <>
          <div className={row}>
            <Action
              variant="default"
              onClick={() => {
                if (finished) {
                  const next = pomodoro && !rest;
                  patch({
                    rest: next,
                    left: null,
                    end: Date.now() + (next ? pause : work) * 60000,
                  });
                } else if (end)
                  patch({ end: 0, left: Math.max(1, Math.ceil((end - Date.now()) / 1000)) });
                else patch({ end: Date.now() + left * 1000, left: null });
              }}
            >
              {finished
                ? pomodoro && !rest
                  ? 'Start break'
                  : 'Start focus'
                : end
                  ? 'Pause'
                  : left < duration
                    ? 'Resume'
                    : 'Start'}
            </Action>
            <Action onClick={() => patch({ end: 0, left: null, rest: false })}>Reset</Action>
          </div>
          {!end && (
            <Reveal title={<> Session lengths</>}>
              <div className={row}>
                <Choice
                  label="Mode"
                  value={pomodoro ? 'Pomodoro' : 'Countdown'}
                  options={['Pomodoro', 'Countdown']}
                  onChange={(mode) => patch({ mode, rest: false, left: null })}
                />
                {(pomodoro ? ['work', 'break'] : ['work']).map((key) => (
                  <label key={key}>
                    {key} (min){' '}
                    <Input
                      className="w-20"
                      inputMode="numeric"
                      min="1"
                      max="720"
                      defaultValue={key === 'work' ? work : pause}
                      onBlur={(ev) => {
                        const n = Math.min(
                          720,
                          Math.max(
                            1,
                            Math.round(Number(ev.target.value) || (key === 'work' ? work : pause))
                          )
                        );
                        ev.target.value = String(n);
                        patch({ [key]: n, left: null });
                      }}
                    />
                  </label>
                ))}
              </div>
            </Reveal>
          )}
        </>
      )}
      {controls}
    </>
  );
}

export function Countdown(p: WidgetProps) {
  const { items, warning } = useDeadlines(p);
  const data = p.card.data ?? {};
  const now = useNow();
  const { controls, alertUser } = useAlerts();
  const source = String(data.source || p.card.ref || (p.shared || data.date ? 'Custom' : 'Next'));
  const dates = items
    .map((a) => ({
      a,
      time: Date.parse(a.endDate?.slice(0, 10) + 'T' + (a.endTime?.slice(0, 5) || '23:59')),
    }))
    .filter((d) => Number.isFinite(d.time))
    .sort((a, b) => a.time - b.time);
  const selected = dates.find((d) =>
    source === 'Next'
      ? d.time > now - 60000 && ['ONGOING', 'UPCOMING'].includes(d.a.status)
      : String(d.a.id) === source
  );
  const date = String(data.date || '');
  const target = source === 'Custom' ? Date.parse(date) : selected?.time;
  const seconds = target && now ? Math.max(0, Math.ceil((target - now) / 1000)) : 0;
  const precision = String(data.precision || 'Minutes');
  const style = String(data.style || 'Tiles');
  const units = [
    Math.floor(seconds / 86400) + 'd',
    (Math.floor(seconds / 3600) % 24) + 'h',
    (Math.floor(seconds / 60) % 60) + 'm',
    (seconds % 60) + 's',
  ].slice(0, ['Days', 'Hours', 'Minutes', 'Seconds'].indexOf(precision) + 1);
  const lead = Number(data.lead || 0);
  const last = useRef(0);
  useEffect(() => {
    if (!target || !now) return;
    const threshold = target - lead * 60000;
    if (now >= threshold && now - target < 60000 && last.current !== target) {
      last.current = target;
      alertUser(
        (selected?.a.title || p.card.title) +
          (target > now ? ' in ' + Math.ceil((target - now) / 60000) + ' min' : ' is due')
      );
    }
  }, [target, now, lead, alertUser, p.card.title, selected]);
  function patch(next: Record<string, unknown>) {
    p.update({ data: { ...data, ...next } });
  }
  return (
    <>
      {selected && <strong>{selected.a.title}</strong>}
      {target && now ? (
        <>
          <div className={row + ' justify-center text-xl font-bold tabular-nums'}>
            {seconds
              ? units.map((unit) => (
                  <span
                    className={
                      style === 'Tiles' ? 'bg-brand-dim rounded-lg p-2' : 'text-brand-strong'
                    }
                    key={unit}
                  >
                    {unit}
                  </span>
                ))
              : 'Event reached'}
          </div>
          <small>{new Date(target).toLocaleString()}</small>
        </>
      ) : (
        <span>Choose an event or set a date.</span>
      )}
      {warning}
      {!p.readOnly && (
        <>
          {!p.shared && (
            <Choice
              label="Event"
              value={source}
              options={[
                ['Next', 'Next SchoolSoft deadline'],
                'Custom',
                ...dates.map(({ a }) => [String(a.id), a.title] as [string, string]),
              ]}
              onChange={(source) => patch({ source })}
            />
          )}
          {source === 'Custom' && (
            <DateField
              aria-label="Event date"
              withTime
              value={date}
              onChange={(next) => patch({ date: next })}
            />
          )}
          <Reveal title={<> Display & reminder</>}>
            <div className={row}>
              <Choice
                label="Style"
                value={style}
                options={['Tiles', 'Simple']}
                onChange={(style) => patch({ style })}
              />
              <Choice
                label="Precision"
                value={precision}
                options={['Days', 'Hours', 'Minutes', 'Seconds']}
                onChange={(precision) => patch({ precision })}
              />
              <Choice
                label="Reminder"
                value={String(lead)}
                options={[
                  ['0', 'At event'],
                  ['15', '15 min before'],
                  ['60', '1 hour before'],
                  ['1440', '1 day before'],
                ]}
                onChange={(lead) => patch({ lead })}
              />
            </div>
          </Reveal>
        </>
      )}
      {controls}
    </>
  );
}
