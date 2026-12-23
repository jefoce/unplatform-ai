import type { MlxModelKind } from './mlx-layouts'

/** One published size of a model. 16 bits is full precision. */
export interface RecommendedBuild {
  bits: number
  repoId: string

  /** Pinned commit, so a later change in the repo cannot reach users unseen. */
  revision: string
  bytes: number
}

export interface RecommendedModel {
  title: string
  kind: MlxModelKind
  builds: readonly RecommendedBuild[]
}

interface CommunityModel {
  title: string

  /** Middle part of the repo names. */
  slug: string
}

type BuildRow = readonly [bits: number, revision: string, bytes: number]

/** Every build of one model by mflux-community follows one naming rule. */
function community(model: CommunityModel, rows: readonly BuildRow[]): RecommendedModel {
  const { title, slug } = model

  const builds = rows.map(([bits, revision, bytes]) => {
    const suffix = bits === 16 ? 'bf16' : `q${bits}`

    return { bits, repoId: `mflux-community/${slug}-mflux-${suffix}`, revision, bytes }
  })

  return { title, kind: 'image', builds }
}

/**
 * Shown first when adding a model. Any other link works too.
 * Every build passed the check in this app on 2026-12-23.
 */
export const RECOMMENDED_MODELS: readonly RecommendedModel[] = [
  community({ title: 'FLUX.2 klein 4B', slug: 'flux2-klein-4b' }, [
    [3, 'f7b4095cbed7b162e729df7809b1bc8469585e2e', 3632211219],
    [4, '794cd159538149ad9830848508c31f0ea7088e58', 4619699678],
    [5, '3203b8b44dbdb2649a9e3c6ad5b7d7e7cc378093', 5607187738],
    [6, 'b9c78289d309f4836bb18a34134e1b05f7e497f4', 6594676034],
    [8, '755dc213d6767d4a4eae9291dd3f6e829454177e', 8569652902],
    [16, '45572819c402470e3b675e075015512a324055c3', 15975688871],
  ]),
  community({ title: 'FLUX.2 klein 9B', slug: 'flux2-klein-9b' }, [
    [3, 'bfde00df9748e1889ab4fc488a9de8fc429a10b2', 7460095539],
    [4, 'fcbc7528d6b4193cca919390a2a8b5b59e601f65', 9541191417],
    [5, '06ce0ef91ff72a1c0dc9093d21bec5e1aee2cf45', 11622287036],
    [6, '35459eaa1f23e3ec5075eebf001a91214384e2aa', 13703382845],
    [8, '9d2042db8ff36cb27b0a86960a1fbe8433f7464b', 17865574635],
    [16, 'aededfd89382ed86eb74a7f4a3b85697d6bbca55', 33473649865],
  ]),
  // eslint-disable-next-line no-restricted-syntax -- part of a repo name, not a preset id
  community({ title: 'FLUX 3 klein', slug: 'flux-3-image-klein' }, [
    [3, '4db8396ac762dbd9fa2bfacf6479d56a479ac63e', 4187632463],
    [4, '79c0034de040c460e9685bf0127f40af042a2abe', 5333799810],
    [5, '5895f1150b471d4471e2590319dfd6830f151223', 6479967283],
    [6, 'ace05578b60f0185b0c1212d23fb13616d88d6c7', 7626134639],
    [8, '7e46237dea3999a9792959f5e000aeb1b9f9e7df', 9918469497],
    [16, '21fe8910041713351b9bc771b5b2d97388e69304', 18514546829],
  ]),
  community({ title: 'Qwen-Image 2.1 Turbo', slug: 'qwen-image-2-1-turbo' }, [
    [3, 'cdd394fa045e13b6cfab9ef3c92c2b10a3ef3e2c', 8007929586],
    [4, '84970354375db04f65d3cd23ee7890ca11956e37', 9963443646],
    [5, 'cbfe3d581c8bff0153bff3d49ba51c532f60fc75', 11918958460],
    [6, '6cdfe651d6188b4b0251797d1fd136b0c3dd6585', 13874472319],
    [8, '1995ec1590115ef6d27c9e8b3930afa6412a5fb2', 17785501208],
    [16, '402a419808060cf7c75ebd4d672aa0560e687871', 32451646816],
  ]),
  community({ title: 'Qwen-Image 2.1', slug: 'qwen-image-2-1' }, [
    [3, '1794dd7f5763e66e7e6e60ba13bf9aa30cf20283', 8683410084],
    [4, 'b6c0fc76350650482d13aea89b316c28cd487f7f', 10638924144],
    [5, '7697d6b25764289ed29e4996c8eb58408323d3fd', 12594438958],
    [6, '3501b425c7fe0a25d4b0892af3bf260150fe7ed6', 14549952817],
    [8, 'f5c8cc79a6741026a6057546012fba3b0a4b5b25', 18460981706],
    [16, 'cf34f2422e8fa33c2841239dfe3c34f5f319a122', 33127127314],
  ]),
  community({ title: 'Krea 2 Turbo', slug: 'krea-2-turbo' }, [
    [3, '806a0fc9ee47dbedcb48b8bd5104fdf95a087a72', 14174856941],
    [4, 'fa0ba74dc2e50c4288a81216e05487c343196bf7', 15777179097],
    [5, 'ea616a68ac4d79cf987f6b1647902d26e0921588', 17379501713],
    [6, '11ddf295497da5e0947ab45a553ba851b3276464', 18981824478],
    [8, '5f94d7734c8873daddf803721f6423148619f63c', 22186469312],
    [16, '9c08473249c011686898fb024bff79ac02962e7c', 34203807888],
  ]),
  {
    title: 'Ideogram 4.6',
    kind: 'image',
    builds: [
      {
        bits: 4,
        repoId: 'OsaurusAI/Ideogram-4.6-dev-mflux-4bit',
        revision: '12457b1c9a8a5ae560a77acd8ff23598e59ce428',
        bytes: 10723187261,
      },
      {
        bits: 5,
        repoId: 'VisualInference/Ideogram-4.6-dev-MLX-5bit',
        revision: '911a660af5fd090738f19c85ebdfc479e3e96408',
        bytes: 16383726705,
      },
      {
        bits: 6,
        repoId: 'OsaurusAI/Ideogram-4.6-dev-mflux-6bit',
        revision: 'c3bdaa6322990784684b14d50a4ae9c963b31225',
        bytes: 14779702046,
      },
      {
        bits: 8,
        repoId: 'OsaurusAI/Ideogram-4.6-dev-mflux-8bit',
        revision: '00b09f4ba829464145a1fa74a20f9d6f5dfbe86e',
        bytes: 18836217379,
      },
    ],
  },
  community({ title: 'Z-Image Turbo', slug: 'z-image-turbo' }, [
    [3, '2bc63f5d6ed0f8e05b1f4e4396fa0f3042cc64bb', 4630704866],
    [4, 'f427e257d8e6ffa03edd4d9ac554a05809da456c', 5902983962],
    [5, '16b02e59e6861b17dbd152610d88a812303fbca6', 7175263139],
    [6, 'd7afd5957de989f71b51108a70cb764ad2c2166c', 8447542252],
    [8, '4ccff28917346aa9daae49cd3c477cf5260a242c', 10992100817],
    [16, '6bebdd667b2b6f9d08f8c667b5dc94208c2ed37b', 20534017237],
  ]),
  community({ title: 'Z-Image', slug: 'z-image-base' }, [
    [3, '60a40db37cd64e9074bde0f42a49e5861dc32ff2', 4630704944],
    [4, '087eaf40738482a1a99394ce1b490ab12738c1f6', 5902984040],
    [5, '8c59dfe485ad09be4ee2b0253ade22e4a8cc99bb', 7175263217],
    [6, 'fb5a035a7c38314c2940e0f9b46969ed99d3c4cf', 8447542252],
    [8, '8a2ba71f8eac8eeea22cc1d58003a1e75f8cc468', 10992100817],
    [16, '9176635a16e4ef773b7722a609a9540679ae1934', 20534017237],
  ]),
  community({ title: 'Qwen-Image Edit 2511', slug: 'qwen-image-edit-2511' }, [
    [3, '60f9a301eac654bdcaeb10894e2cc68214f0f5e0', 24707189458],
    [4, '3c74aab7dd79e6a8148c329cbca78c00c049ec3b', 28958985020],
    [5, '229bfe098d1695b1a5476fd30a5f900bc3e51b5f', 29813394260],
    [6, '406618ebd23c482473cf07aad763b94a2cd247c9', 32366496553],
    [8, '087317af06b8b2d197f21596d6ae1cd5b1b1c902', 37472701333],
    [16, '58e6f59b555cb8d76b26413911c0324da949fd3b', 56620658702],
  ]),
  community({ title: 'ERNIE-Image Turbo', slug: 'ernie-image-turbo' }, [
    [3, 'b15679b9923dfed20d694df6bafd53ff3ec6ab84', 5198681912],
    [4, '4733fb0c1663bb7f99eddef360a7e881a344d109', 6631626971],
    [5, '958b7b1a9cf8d0927406c29b368c44cd11255f6b', 8064571494],
    [6, 'cc867ee12f681b932ca24ebf7d7a8c4d401d8e7c', 9497516172],
    [8, '1bf0886002924e3b2af5febac79726728a1d4657', 12363405879],
    [16, 'fa06e0ad7d679867bd787045e0fe870764aa77f6', 23110327131],
  ]),
  community({ title: 'MOSS-Image', slug: 'moss-image-sft' }, [
    [3, '6ea27d4713e672227bc7f3b0e2e5620b61098339', 5840608226],
    [4, 'bc3b8a2c0bfa5919d9ba18101633dca007a9a6b6', 7468006461],
    [5, 'caab60183b32df0f8663055b13cae692c41522f2', 9095404664],
    [6, 'b8e52531ddf4a18beafa1d945107fa22a1c4dad3', 10722803037],
    [8, 'c7c9f94ad909beee13d70a9358ed961e86aa35c9', 13977599658],
    [16, '3a19e205b04533046611d8e0b23d8be4fa73363e', 26182917956],
  ]),
  community({ title: 'FLUX.1 dev', slug: 'flux-1-dev' }, [
    [3, 'd20b3e90dfc35a212f5c30a4a80ffee3a561376c', 7520627403],
    [4, '7c437a4213bcf60d4a77f31a34c54ae179cf4530', 9618817156],
    [5, '29d4cb8f2a4da61970d3f454b044b14375773534', 11717006932],
    [6, 'b52aa54fc548739b5413f7069620aa6cce2d0ac2', 13815196422],
    [8, '846a61ed254ef8c3bd777642c9f220ddd1cd56a8', 18011575905],
    [16, 'd9beb3f4855fc80359ef49ef45136c15afc9582f', 33747704824],
  ]),
  {
    title: 'LTX-2.5',
    kind: 'video',
    builds: [
      {
        bits: 4,
        repoId: 'MarceloFSO/ltx-2.5-mlx-q4-fast',
        revision: '281bf05bd23207d6feef708fc2e270f84ba992b5',
        bytes: 30236530631,
      },
      {
        bits: 8,
        repoId: 'dgrauet/ltx-2.5-mlx-q8',
        revision: '746ca9aacb697d2c739f544d68b584214dedcc75',
        bytes: 44961696840,
      },
      {
        bits: 16,
        repoId: 'dgrauet/ltx-2.5-mlx',
        revision: 'e378b7e1b50fcb1795fce74219b40bb0b1ede1e2',
        bytes: 72570830507,
      },
    ],
  },
  {
    title: 'MiniMax-H3',
    kind: 'video',
    builds: [
      {
        bits: 4,
        repoId: 'AbstractFramework/minimax-h3-4bit',
        revision: '49f35d7c06e79c3be3048e34c5d6ba875a48780f',
        bytes: 48175935542,
      },
      {
        bits: 8,
        repoId: 'AbstractFramework/minimax-h3-8bit',
        revision: 'bbe22953c7e08315523ed58eb643d3ab7acd1006',
        bytes: 69022447124,
      },
      {
        bits: 16,
        repoId: 'AbstractFramework/minimax-h3-bf16',
        revision: '3fa65eaa09a1fde5ecc0409fabb4d071d5ab35e1',
        bytes: 123611620696,
      },
    ],
  },
]
