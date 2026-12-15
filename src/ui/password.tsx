'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { cx, inputCls } from './index';
import { Icon } from './icons';

/** Password field with a button that shows or hides what was typed. It hides again whenever the form is sent. */
export function PasswordInput({ show, hide, className, inputClassName = inputCls, ...p }: Omit<ComponentProps<'input'>, 'type'> & { show: string; hide: string; inputClassName?: string }) {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.form;
    const off = () => setOn(false);
    form?.addEventListener('submit', off);
    return () => form?.removeEventListener('submit', off);
  }, []);
  return (
    <span dir="ltr" className={cx('relative block', className)}>
      <input ref={ref} type={on ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} {...p} className={cx(inputClassName, 'h-full pe-11 text-start')} />
      <button type="button" aria-label={on ? hide : show} title={on ? hide : show} onClick={() => setOn(!on)}
        className="absolute inset-y-0 end-0 flex w-11 cursor-pointer items-center justify-center rounded-xs text-muted transition-colors hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
        <Icon name={on ? 'eye-off' : 'eye'} size={18} />
      </button>
    </span>
  );
}
