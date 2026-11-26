'use client';

import * as React from 'react';
import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar';
import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';
import { cva, type VariantProps } from 'class-variance-authority';
import { ArrowRightIcon, MailIcon, UsersIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import { ArcadeBackdrop } from '../../src/components/ArcadeBackdrop.tsx';

/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

export interface WaitlistAvatar {
  /** Image URL. */
  src: string;
  name: string;
  /** Initials shown while the image loads or if it fails. */
  fallback: string;
}

export interface WaitlistSocialLinks {
  twitch?: string;
  facebook?: string;
  instagram?: string;
}

export interface Waitlist04Props {
  /** People shown in the stacked avatar group of the footer. */
  avatars?: WaitlistAvatar[];
  brandName?: string;
  badgeLabel?: string;
  title?: string;
  description?: string;
  emailPlaceholder?: string;
  submitLabel?: string;
  /** Small print under the form. */
  note?: string;
  /** Number shown in the footer sentence, e.g. "25,125". */
  memberCount?: string;
  followLabel?: string;
  socialLinks?: WaitlistSocialLinks;
  /** Called with the email when the default form is submitted. */
  onSubmit?: (email: string) => void;
  /** Optional custom interactive body (e.g. Sign In / Sign Up / Google Login). */
  children?: React.ReactNode;
  className?: string;
}

/* -------------------------------------------------------------------------- */
/*                             Brand Emblem SVG                               */
/* -------------------------------------------------------------------------- */

function ZennCrestLogo({ className }: { className?: string }) {
  return (
    <svg
      width='36'
      height='36'
      viewBox='0 0 64 64'
      fill='none'
      xmlns='http://www.w3.org/2000/svg'
      className={className}
      aria-hidden='true'
    >
      <circle cx='32' cy='32' r='30' fill='#1e3a8a' />
      <circle cx='32' cy='32' r='26' fill='#2563eb' stroke='#facc15' strokeWidth='3' />
      <circle cx='32' cy='32' r='16' fill='#09090b' />
      <circle cx='32' cy='32' r='8' fill='#ffffff' />
      <text
        x='32'
        y='35.5'
        textAnchor='middle'
        fill='#09090b'
        fontSize='10.5'
        fontWeight='900'
        fontFamily='JetBrains Mono, monospace'
      >
        8
      </text>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                            Primitives & UI Parts                           */
/* -------------------------------------------------------------------------- */

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border border-transparent px-3 py-1 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>svg]:pointer-events-none [&>svg]:size-3.5',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground border-border/80',
        destructive: 'bg-destructive text-white',
        outline: 'border-border text-foreground',
        ghost: 'text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot='badge'
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive: 'bg-destructive text-white hover:bg-destructive/90',
        outline:
          'border border-border bg-background text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-10 rounded-md px-6',
        icon: 'size-9',
        'icon-sm': 'size-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot='button'
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot='input'
      className={cn(
        'h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base text-foreground shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    />
  );
}

export function InputGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='input-group'
      role='group'
      className={cn(
        'group/input-group relative flex h-10 w-full min-w-0 items-center rounded-lg border border-input bg-background shadow-xs transition-[color,box-shadow] outline-none',
        'has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-[3px] has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20',
        className,
      )}
      {...props}
    />
  );
}

export function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & { align?: 'inline-start' | 'inline-end' }) {
  return (
    <div
      role='group'
      data-slot='input-group-addon'
      data-align={align}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        e.currentTarget.parentElement?.querySelector('input')?.focus();
      }}
      className={cn(
        'flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none [&>svg:not([class*="size-"])]:size-4',
        align === 'inline-start' ? 'order-first pl-3' : 'order-last pr-3',
        className,
      )}
      {...props}
    />
  );
}

export function InputGroupInput({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <Input
      data-slot='input-group-control'
      className={cn(
        'flex-1 h-full rounded-none border-0 bg-transparent px-3 shadow-none ring-0 focus-visible:ring-0',
        className,
      )}
      {...props}
    />
  );
}

function Avatar({
  className,
  size = 'default',
  ...props
}: AvatarPrimitive.Root.Props & {
  size?: 'default' | 'sm' | 'lg';
}) {
  return (
    <AvatarPrimitive.Root
      data-slot='avatar'
      data-size={size}
      className={cn(
        'relative flex size-8 shrink-0 overflow-hidden rounded-full select-none',
        className,
      )}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: AvatarPrimitive.Image.Props) {
  return (
    <AvatarPrimitive.Image
      data-slot='avatar-image'
      className={cn('aspect-square size-full object-cover', className)}
      {...props}
    />
  );
}

function AvatarFallback({ className, ...props }: AvatarPrimitive.Fallback.Props) {
  return (
    <AvatarPrimitive.Fallback
      data-slot='avatar-fallback'
      className={cn(
        'flex size-full items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TooltipProvider({ delay = 0, ...props }: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider delay={delay} {...props} />;
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root {...props} />;
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot='tooltip-trigger' {...props} />;
}

function TooltipContent({
  className,
  side = 'top',
  sideOffset = 6,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<TooltipPrimitive.Positioner.Props, 'side' | 'sideOffset'>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner side={side} sideOffset={sideOffset} className='z-50'>
        <TooltipPrimitive.Popup
          data-slot='tooltip-content'
          className={cn(
            'z-50 w-fit origin-(--transform-origin) rounded-md bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-md',
            className,
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Decorations                                */
/* -------------------------------------------------------------------------- */

function TiltLines() {
  return (
    <svg
      width='60'
      height='57'
      viewBox='0 0 60 57'
      fill='none'
      xmlns='http://www.w3.org/2000/svg'
      className='text-border pointer-events-none shrink-0'
      aria-hidden='true'
    >
      <line x1='5.33793' y1='-0.368889' x2='73.3379' y2='63.6311' stroke='currentColor' />
      <line x1='-6.66207' y1='-0.368889' x2='61.3379' y2='63.6311' stroke='currentColor' />
      <line x1='-18.6621' y1='-0.368889' x2='49.3379' y2='63.6311' stroke='currentColor' />
      <line x1='-30.6621' y1='-0.368889' x2='37.3379' y2='63.6311' stroke='currentColor' />
      <line x1='-42.6621' y1='-0.368889' x2='25.3379' y2='63.6311' stroke='currentColor' />
      <line x1='17.3379' y1='-0.368889' x2='85.3379' y2='63.6311' stroke='currentColor' />
      <line x1='29.3379' y1='-0.368889' x2='97.3379' y2='63.6311' stroke='currentColor' />
      <line x1='41.3379' y1='-0.368889' x2='109.338' y2='63.6311' stroke='currentColor' />
      <line x1='53.3379' y1='-0.368889' x2='121.338' y2='63.6311' stroke='currentColor' />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*                          Background Ripple Grid                            */
/* -------------------------------------------------------------------------- */

interface DivGridProps {
  className?: string;
  rows: number;
  cols: number;
  cellSize: number;
  borderColor: string;
  fillColor: string;
  clickedCell: { row: number; col: number } | null;
  onCellClick?: (row: number, col: number) => void;
  interactive?: boolean;
}

function DivGrid({
  className,
  rows = 12,
  cols = 30,
  cellSize = 56,
  borderColor = '#e5e7eb',
  fillColor = '#f4f4f5',
  clickedCell = null,
  onCellClick = () => {},
  interactive = true,
}: DivGridProps) {
  const cells = React.useMemo(() => Array.from({ length: rows * cols }, (_, idx) => idx), [rows, cols]);

  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
    gridTemplateRows: `repeat(${rows}, ${cellSize}px)`,
    width: cols * cellSize,
    height: rows * cellSize,
    marginInline: 'auto',
  };

  return (
    <div className={cn('relative z-[3]', className)} style={gridStyle}>
      {cells.map((idx) => {
        const rowIdx = Math.floor(idx / cols);
        const colIdx = idx % cols;
        const distance = clickedCell ? Math.hypot(clickedCell.row - rowIdx, clickedCell.col - colIdx) : 0;
        const delay = clickedCell ? Math.max(0, distance * 55) : 0;
        const duration = 200 + distance * 80;
        const style = clickedCell
          ? ({
              '--delay': `${delay}ms`,
              '--duration': `${duration}ms`,
            } as React.CSSProperties)
          : {};

        return (
          <div
            key={idx}
            className={cn(
              'relative border-[0.5px] opacity-45 transition-opacity duration-150 will-change-transform hover:opacity-85',
              clickedCell && 'animate-cell-ripple',
              !interactive && 'pointer-events-none',
            )}
            style={{
              backgroundColor: fillColor,
              borderColor,
              ...style,
            }}
            onClick={interactive ? () => onCellClick?.(rowIdx, colIdx) : undefined}
          />
        );
      })}
    </div>
  );
}

export function BackgroundRippleEffect({
  rows = 14,
  cols = 30,
  cellSize = 56,
}: {
  rows?: number;
  cols?: number;
  cellSize?: number;
}) {
  const [clickedCell, setClickedCell] = React.useState<{ row: number; col: number } | null>(null);
  const [rippleKey, setRippleKey] = React.useState(0);

  return (
    <div className='absolute inset-0 h-full w-full overflow-hidden'>
      <div className='relative h-full w-full overflow-hidden'>
        <DivGrid
          key={`base-${rippleKey}`}
          className='mask-radial-from-20% mask-radial-at-center opacity-70'
          rows={rows}
          cols={cols}
          cellSize={cellSize}
          borderColor='var(--border)'
          fillColor='transparent'
          clickedCell={clickedCell}
          onCellClick={(row, col) => {
            setClickedCell({ row, col });
            setRippleKey((k) => k + 1);
          }}
          interactive
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Waitlist 04                                */
/* -------------------------------------------------------------------------- */

const DEFAULT_AVATARS: WaitlistAvatar[] = [
  {
    src: '/src/assets/images/avatar_ace_1795666735369.jpg',
    fallback: 'AS',
    name: 'Ace Striker',
  },
  {
    src: '/src/assets/images/avatar_royale_1795666736035.jpg',
    fallback: 'LR',
    name: 'Lady Royale',
  },
  {
    src: '/src/assets/images/avatar_shark_1795666735119.jpg',
    fallback: 'CS',
    name: 'Club Shark',
  },
  {
    src: '/src/assets/images/avatar_master_1795666735925.jpg',
    fallback: 'GM',
    name: 'Grandmaster',
  },
];

export function Waitlist04({
  avatars = DEFAULT_AVATARS,
  brandName = 'ZENN BILLIARD',
  badgeLabel = '15,000 Free Starter Coins',
  title = 'Championship Billiard Club',
  description = 'Step onto precision felt with friends in live 8 Ball and 9 Ball rooms, 2v2 squads, or challenge Grandmaster Pro AI.',
  emailPlaceholder = 'Enter your email address',
  submitLabel = 'Continue',
  note = 'Instant access with Google Sign In, Email, or Guest Play.',
  memberCount = '25,125',
  followLabel = 'Club Channels',
  socialLinks = { twitch: '#club', facebook: '#club', instagram: '#club' },
  onSubmit,
  children,
  className,
}: Waitlist04Props) {
  const [email, setEmail] = React.useState('');

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSubmit?.(email);
  };

  return (
    <div
      className={cn(
        'waitlist-studio-theme relative flex min-h-screen flex-col justify-between overflow-hidden text-foreground',
        className,
      )}
    >
      <ArcadeBackdrop variant='auth' />

      {/* Top Band: Crisp White Frosted Header + Cobalt Crest */}
      <header className='relative z-10 border-b border-white/60 bg-white/90 backdrop-blur-md shadow-sm'>
        <div className='mx-auto flex max-w-6xl items-center overflow-hidden px-4 sm:px-6 lg:px-8'>
          <TiltLines />
          <div className='flex flex-1 items-center justify-center border-x border-blue-100 px-4 py-2 sm:px-6'>
            <a
              href='#top'
              onClick={(e) => e.preventDefault()}
              className='flex items-center gap-2.5'
            >
              <ZennCrestLogo />
              <span className='font-display text-lg sm:text-xl font-black tracking-wide text-blue-900'>
                {brandName}
              </span>
            </a>
          </div>
          <TiltLines />
        </div>
      </header>

      {/* Main Band: Sunlit Pool Horizon + Centered Crisp White Auth Card */}
      <main className='relative z-10 flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-5 sm:px-6 sm:py-6 lg:px-8'>
        <div className='relative z-10 mx-auto flex w-full max-w-lg flex-col items-center rounded-3xl border-2 border-white/85 bg-white/95 p-5 sm:p-7 text-center shadow-[0_24px_60px_rgba(15,36,98,0.42)] backdrop-blur-md'>
          <Badge variant='secondary' className='mb-2.5 border-amber-300 bg-amber-100 text-amber-950 text-xs font-bold'>
            <UsersIcon className='size-3.5 text-red-600' />
            <span>{badgeLabel}</span>
          </Badge>

          <h1 className='font-display mb-1.5 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl'>
            {title}
          </h1>

          <p className='mb-4 max-w-md text-xs leading-relaxed text-slate-600 sm:text-sm'>
            {description}
          </p>

          {children ? (
            <div className='w-full'>{children}</div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className='flex w-full items-center gap-3 max-sm:flex-col max-sm:items-stretch'
            >
              <InputGroup className='flex-1 bg-background'>
                <InputGroupAddon>
                  <MailIcon className='size-4' />
                </InputGroupAddon>
                <InputGroupInput
                  type='email'
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={emailPlaceholder}
                  required
                />
              </InputGroup>
              <Button type='submit' size='lg' className='h-10 gap-2 text-sm font-semibold'>
                <span>{submitLabel}</span>
                <ArrowRightIcon className='size-4' />
              </Button>
            </form>
          )}

          {note && <p className='mt-3 text-xs font-medium text-slate-500'>{note}</p>}
        </div>
      </main>

      {/* Bottom Band: Crisp White Frosted Footer + Stacked Club Avatars */}
      <footer className='relative z-10 border-t border-white/60 bg-white/90 backdrop-blur-md'>
        <div className='mx-auto flex max-w-6xl items-center overflow-hidden px-4 sm:px-6 lg:px-8'>
          <TiltLines />
          <div className='flex flex-1 flex-wrap items-center justify-between gap-4 border-x border-blue-100 px-4 py-2 sm:px-6'>
            <div className='flex items-center gap-3 max-sm:w-full max-sm:flex-col max-sm:justify-center max-sm:text-center'>
              <TooltipProvider>
                <div className='flex -space-x-2.5'>
                  {avatars.map((avatar, index) => (
                    <Tooltip key={index}>
                      <TooltipTrigger>
                        <Avatar className='size-8 ring-2 ring-blue-500/30 transition-all duration-300 ease-in-out hover:z-10 hover:-translate-y-0.5 hover:scale-105'>
                          <AvatarImage src={avatar.src} alt={avatar.name} />
                          <AvatarFallback className='text-[10px]'>{avatar.fallback}</AvatarFallback>
                        </Avatar>
                      </TooltipTrigger>
                      <TooltipContent>{avatar.name}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              </TooltipProvider>

              <p className='text-xs font-medium text-slate-600 sm:text-sm'>
                Join <span className='font-bold text-blue-900'>{memberCount}</span> cueists on the table
              </p>
            </div>

            <div className='flex items-center gap-4 max-sm:w-full max-sm:justify-center'>
              <span className='text-xs font-bold text-blue-900 sm:text-sm'>{followLabel}</span>
              <div className='flex items-center gap-3 text-blue-700'>
                {socialLinks.twitch && (
                  <a
                    href={socialLinks.twitch}
                    onClick={(e) => e.preventDefault()}
                    aria-label='Club Stream'
                    className='hover:text-red-600 transition-colors'
                  >
                    <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                      <path d='M21 2H3v16h5v4l4-4h5l4-4V2zm-10 9V7m5 4V7' />
                    </svg>
                  </a>
                )}
                {socialLinks.facebook && (
                  <a
                    href={socialLinks.facebook}
                    onClick={(e) => e.preventDefault()}
                    aria-label='Community Page'
                    className='hover:text-blue-900 transition-colors'
                  >
                    <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                      <path d='M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z' />
                    </svg>
                  </a>
                )}
                {socialLinks.instagram && (
                  <a
                    href={socialLinks.instagram}
                    onClick={(e) => e.preventDefault()}
                    aria-label='Club Highlights'
                    className='hover:text-amber-600 transition-colors'
                  >
                    <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.75' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                      <rect width='20' height='20' x='2' y='2' rx='5' ry='5' />
                      <path d='M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z' />
                      <line x1='17.5' x2='17.51' y1='6.5' y2='6.5' />
                    </svg>
                  </a>
                )}
              </div>
            </div>
          </div>
          <TiltLines />
        </div>
      </footer>
    </div>
  );
}

export const Waitlist = Waitlist04;
export default Waitlist04;
