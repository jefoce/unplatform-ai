import { isNil } from 'lodash-es'

import type { Dict } from '../utility-types'
import type { PriceLine } from './line-types'

/** Billed unit of one provider price line. */
export const PRICE_UNITS = ['image', 'token'] as const
export type PriceUnit = (typeof PRICE_UNITS)[number]

export const IMAGE_BILLABLE_KINDS = ['output_image', 'input_image', 'input_text'] as const
export type ImageBillableKind = (typeof IMAGE_BILLABLE_KINDS)[number]

/** One live pricing line, verbatim from the provider list. */
export interface ImagePriceLine {
  billable: ImageBillableKind
  unit: PriceUnit
  costUsd: number
  variant: string | null
}

export const ASPECT_BUCKETS = ['square', 'wide', 'tall'] as const
export type AspectBucket = (typeof ASPECT_BUCKETS)[number]

export const PRICING_FORMULAS = [
  'perSecond',
  'videoTokens',
  'perImage',
  'imageTokens',
  'perRun',
] as const

type PricingFormula = (typeof PRICING_FORMULAS)[number]

export const QUOTE_UNITS = ['second', 'image', 'token', 'run'] as const

type QuoteUnit = (typeof QUOTE_UNITS)[number]

export const QUOTE_SOURCES = ['live', 'fallback'] as const
export type QuoteSource = (typeof QUOTE_SOURCES)[number]

export type SkuTable = Readonly<Dict<number>>

/**
 * Live and list SKU rates for one preset.
 */
export interface PricingInfo {
  skus: Dict<number>
  listSkus: Dict<number>
  lines?: readonly PriceLine[]
  listLines?: readonly PriceLine[]
  discount: number
  source: 'live' | 'fallback' | 'mock'
  fetchedAt: string
}

export type ResolutionTiers = Readonly<Partial<Record<string, string>>>

/** Generic conditions every formula and provider adapter share. */
export interface SkuCondition {
  resolution?: string
  quality?: string
  aspect?: AspectBucket
  audio?: boolean
  hasVideoInput?: boolean
  hasTier?: boolean
}

/** First rule whose every set condition matches wins. */
export interface SkuRule {
  when: SkuCondition
  key: string
}

export interface TokenRule {
  when: SkuCondition
  tokens: number
}

/**
 * Token counts are preset facts, never provider data.
 */
interface TokenConfig {
  output: readonly TokenRule[]
  reference?: number
}

/**
 * Which context criteria narrow the provider lines for a billing model.
 */
export interface BillingCriteria {
  usesResolution: boolean
  usesQuality: boolean
  usesAudio: boolean
  usesVideoInput: boolean
}

export interface BillingReferenceOutput {
  billable: 'reference_output'
  when: 'image_reference'
}

export interface BillingReferenceImage {
  billable: 'reference_image'
  unit: 'image'
}

export interface BillingInputVideo {
  billable: 'input_video'
  unit: 'second'
}

interface BillingModelBase {
  outputBillable: 'output'
  criteria: BillingCriteria
  referenceOutput?: BillingReferenceOutput
  referenceImages?: BillingReferenceImage
  inputVideo?: BillingInputVideo
}

export interface PerSecondBillingModel extends BillingModelBase {
  kind: 'perSecond'
  outputUnit: 'second'
}

export interface VideoTokenBillingModel extends BillingModelBase {
  kind: 'videoTokens'
  outputUnit: 'token'
}

/**
 * How a preset turns normalized provider lines into a price.
 */
export type VideoBillingModel = PerSecondBillingModel | VideoTokenBillingModel

export interface ImageTokenRulePlan {
  kind: 'rules'
  rules: readonly TokenRule[]
  approximateReason: string | null
}

export interface ImageTokenMeasuredPlan {
  kind: 'measured'
  squareTokens: Readonly<Record<string, number>>
  fallbackRules: readonly TokenRule[]
  scaleReason: string
  fallbackReason: string
}

export interface ImageTokenConstantPlan {
  kind: 'constant'
  tokens: number
  approximateReason: string | null
}

export interface ImageTokenAnchorPlan {
  kind: 'anchors'
  exact: Readonly<Record<string, number>>
  scaled: Readonly<Record<string, number>>
  approximateReason: string
}

export type ImageOutputTokenPlan =
  ImageTokenRulePlan | ImageTokenMeasuredPlan | ImageTokenConstantPlan | ImageTokenAnchorPlan

export interface ImageTextBilling {
  billable: 'input_text'
  unit: 'token'
  fixedTokens?: number
  isOptional: boolean
  approximateReason: string | null
}

export interface ImageReferenceTokenBilling {
  billable: 'input_image'
  unit: 'token'
  tokens: number
  isOptional: boolean
  approximateReason: string | null
}

export interface ImageReferenceImageBilling {
  billable: 'input_image'
  unit: 'image'
  isOptional: boolean
}

export interface ImagePerImageBillingModel {
  kind: 'imagePerImage'
  outputBillable: 'output'
  outputUnit: 'image'
  criteria: BillingCriteria
  qualityByResolution: Readonly<Record<string, string>>
  referenceImages: ImageReferenceImageBilling | null
}

export interface ImageTokenBillingModel {
  kind: 'imageTokens'
  outputBillable: 'output'
  outputUnit: 'token'
  outputTokens: ImageOutputTokenPlan
  inputText: ImageTextBilling | null
  inputImage: ImageReferenceTokenBilling | null
}

export type ImageBillingModel = ImagePerImageBillingModel | ImageTokenBillingModel

export type BillingModel = VideoBillingModel | ImageBillingModel

/**
 * True when the billing model belongs to a video preset.
 */
export function isVideoBillingModel(billing: BillingModel): billing is VideoBillingModel {
  return billing.kind === 'perSecond' || billing.kind === 'videoTokens'
}

interface PricingConfigBase {
  fallback: SkuTable
  tiers?: ResolutionTiers
  fps?: number
  tokens?: TokenConfig
  minBillableSec?: number
  referenceVideoFactor?: number

  /**
   * A mask run sends extra images the SKU lines cannot price, so the estimate
   * shows unknown instead of a low number.
   */
  isMaskPriceUnknown?: boolean
}

/**
 * Billed pricing for shipped models. The billing model is authoritative.
 */
export interface BilledPricingConfig extends PricingConfigBase {
  billing: BillingModel
  formula?: never
  skuRules?: never
}

/**
 * Legacy pricing for custom, tool and local models without a billing model.
 */
export interface LegacyPricingConfig extends PricingConfigBase {
  billing?: never
  formula: PricingFormula
  skuRules: readonly SkuRule[]
}

/**
 * One serializable pricing rule per binding.
 */
export type PricingConfig = BilledPricingConfig | LegacyPricingConfig

/**
 * True when the pricing carries the authoritative billing model.
 */
export function hasBilling(pricing: PricingConfig): pricing is BilledPricingConfig {
  return !isNil(pricing.billing)
}

export interface SkuContext {
  resolution?: string
  quality?: string
  aspect?: AspectBucket
  audio?: boolean
  hasVideoInput?: boolean
}

export interface FormulaResult {
  perUnit: number
  total: number
  isApproximate: boolean
  unit: QuoteUnit
}

export interface Quote extends FormulaResult {
  source: QuoteSource

  /**
   * Why an approximate quote cannot be exact.
   */
  reason?: string | null
}

/**
 * Price shown before generation and in pickers.
 * Carries the list total when the rate is discounted.
 * Null amounts mean the model is known but a mask run cannot be priced.
 */
export interface PriceQuote {
  usd: number | null
  listUsd: number | null
  discount: number
  isApproximate: boolean
  isLearned: boolean
  unit: PriceUnit
  perImageUsd: number | null

  /**
   * Why an approximate or unknown quote cannot be exact.
   */
  reason?: string | null
}
