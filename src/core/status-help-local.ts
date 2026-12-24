import type { StatusHelp, StatusKey } from './status-help'

const FREE = 'No, it runs on your Mac'
const STOPS = 'No. The run stops with the app.'

const LOCAL_HELP: Partial<Record<StatusKey, Partial<StatusHelp>>> = {
  processing: {
    what: 'Waiting 10 seconds before it starts',
    charged: FREE,
    quit: 'No. If the app is closed for more than a minute, this run does not start.',
  },
  uploading: { what: 'Handing your files to the MLX engine', charged: FREE, quit: STOPS },
  sending: { what: 'Handing the job to the MLX engine', charged: FREE, quit: STOPS },
  pending: { what: 'The MLX engine is starting it', cancel: 'Yes', charged: FREE, quit: STOPS },
  generating: {
    what: 'The model runs on your Mac',
    cancel: 'Yes, with Cancel',
    charged: FREE,
    quit: STOPS,
  },
  queued_n: {
    what: 'Your Mac runs one job at a time, and this one is waiting for its turn',
    cancel: 'Yes, with Cancel',
    charged: FREE,
    quit: 'No. Waiting runs are lost when the app closes.',
  },
  waiting_comfyui: {
    label: 'Waiting for its turn',
    what: 'Your Mac runs one job at a time',
    cancel: 'Yes, with Cancel',
    charged: FREE,
    quit: 'No. Waiting runs are lost when the app closes.',
  },
  endpoint_unreachable: {
    label: 'Waiting for the MLX engine',
    what: 'The engine is updating or does not answer. If Settings > Engine shows a problem, press Download there. Otherwise restart the app',
    cancel: 'Yes, with Cancel',
    charged: FREE,
    quit: STOPS,
  },
  downloading: { charged: FREE },
  completed: { charged: FREE },
  failed: { charged: FREE },
  expired: { charged: FREE },
  cancelled: { what: 'You cancelled it', charged: FREE },
}

interface LocalHelpOptions {
  key: StatusKey
  isLocal: boolean
}

/** Status help with the wording for a run on this Mac. */
export function localStatusHelp(help: StatusHelp, options: LocalHelpOptions): StatusHelp {
  const { key, isLocal } = options

  if (!isLocal) {
    return help
  }

  return { ...help, ...LOCAL_HELP[key] }
}
