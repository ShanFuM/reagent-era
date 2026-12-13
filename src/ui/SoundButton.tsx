import type { ComponentPropsWithoutRef } from 'react';
import { sfx } from '../audio/sound';
import type { SfxName } from '../audio/sound';

type Props = ComponentPropsWithoutRef<'button'> & { sound?: SfxName | false };

export default function SoundButton({ sound = 'tap', onClick, ...props }: Props) {
  return (
    <button
      type="button"
      {...props}
      onClick={(event) => {
        if (sound) sfx(sound);
        onClick?.(event);
      }}
    />
  );
}
