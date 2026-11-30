/**
 * Domain types for the LuBella AI Marketing Manager.
 * These mirror the marketing database shapes and the read-only
 * product cache pulled from the existing management app.
 */

export type UserRole = 'OWNER' | 'STAFF' | 'SUPPLIER';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BrandSettings {
  id: string;
  business_name: string;
  tagline: string | null;
  primary_color: string;
  secondary_color: string;
  logo_url: string | null;
  whatsapp_number: string | null;
  telegram_username: string | null;
  address: string | null;
  working_hours: string | null;
  updated_at: string;
}

export type CampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export interface Campaign {
  id: string;
  name: string;
  objective: string;
  product_ids: string[];
  target_audience: string | null;
  platforms: string[]; // e.g. ['whatsapp', 'telegram', 'instagram']
  start_date: string;
  end_date: string | null;
  status: CampaignStatus;
  budget: number | null;
  performance_indicators: Record<string, unknown> | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type ContentStatus =
  | 'Draft'
  | 'Generating'
  | 'Pending Approval'
  | 'Changes Requested'
  | 'Rejected'
  | 'Approved'
  | 'Scheduled'
  | 'Publishing'
  | 'Published'
  | 'Failed';

export interface ContentPost {
  id: string;
  campaign_id: string | null;
  title: string;
  caption: string;
  hashtags: string[];
  product_ids: string[];
  image_urls: string[];
  target_platform: string;
  suggested_time: string | null;
  campaign_objective: string | null;
  ai_metadata: Record<string, unknown> | null;
  status: ContentStatus;
  version: number;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ContentAsset {
  id: string;
  content_post_id: string;
  asset_type: 'image' | 'video';
  url: string;
  storage_path: string;
  file_size: number | null;
  created_at: string;
}

export interface PostTarget {
  id: string;
  content_post_id: string;
  platform: string;
  external_post_id: string | null;
  status: ContentStatus;
  published_at: string | null;
  error_message: string | null;
  retry_count: number;
  idempotency_key: string;
  created_at: string;
  updated_at: string;
}

export interface Approval {
  id: string;
  content_post_id: string;
  version: number;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Changes Requested';
  reviewer_id: string;
  reviewer_name: string | null;
  comment: string | null;
  created_at: string;
}

export interface PublishingJob {
  id: string;
  content_post_id: string;
  platform: string;
  status: 'Queued' | 'Publishing' | 'Published' | 'Failed';
  external_post_id: string | null;
  error_message: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

export interface PostMetric {
  id: string;
  content_post_id: string;
  platform: string;
  post_date: string;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  engagement_rate: number | null;
  collected_at: string;
}

export interface CampaignMetric {
  id: string;
  campaign_id: string;
  date: string;
  posts_published: number;
  total_reach: number;
  total_impressions: number;
  total_likes: number;
  total_comments: number;
  total_shares: number;
  total_clicks: number;
  attributed_orders: number | null;
  attributed_revenue: number | null;
  collected_at: string;
}

export interface ProductCache {
  id: string;
  product_id: string;        // id in the management app
  product_code: string;
  name: string;
  category: string | null;
  selling_price: number;
  image_url: string | null;
  description: string | null;
  available_inventory: number | null;
  status: 'AVAILABLE' | 'LOW' | 'OUT';
  synced_at: string;
}

export interface SyncRun {
  id: string;
  source: string;            // 'management-app' | 'manual' | 'scheduled'
  status: 'RUNNING' | 'SUCCESS' | 'FAILED';
  started_at: string;
  finished_at: string | null;
  table_count: number | null;
  row_count: number | null;
  error_message: string | null;
}

export interface AIGeneration {
  id: string;
  agent: 'content_creator' | 'campaign_manager' | 'product_analyst' | 'customer_engagement' | 'marketing_analyst';
  prompt: string;
  output: Record<string, unknown>;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  created_by: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  note: string | null;
  created_at: string;
}

/** Dashboard summary */
export interface ExecutiveSummary {
  posts_published: number;
  posts_pending_approval: number;
  total_reach: number;
  total_impressions: number;
  total_likes: number;
  total_comments: number;
  total_shares: number;
  total_clicks: number;
  engagement_rate: number | null;
  active_campaigns: number;
  scheduled_posts: number;
  failed_jobs: number;
}

/** Read-only product from the management app's public catalog */
export interface ReadOnlyProduct {
  id: string;
  product_code: string;
  name: string;
  category_name: string | null;
  selling_price: number;
  image_url: string | null;
  description: string | null;
  availability: 'AVAILABLE' | 'LOW' | 'OUT';
  active: boolean;
}

/** Connected social media account (Telegram channel, Facebook Page, Instagram) */
export interface SocialAccount {
  id: string;
  platform: 'telegram' | 'facebook' | 'instagram' | 'tiktok';
  account_id: string;        // platform-specific ID (chat_id, page_id, ig_user_id, tiktok open_id)
  account_name: string;
  account_handle: string | null;
  access_token: string | null;   // encrypted, server-side only
  token_expires_at: string | null;
  is_connected: boolean;
  connection_status: 'connected' | 'disconnected' | 'error';
  last_error: string | null;
  connected_at: string | null;
  updated_at: string;
}

/** Publishing log — every publish attempt recorded for audit */
export interface PublishingLog {
  id: string;
  content_post_id: string;
  platform: string;
  external_post_id: string | null;
  status: 'success' | 'failed' | 'rate_limited';
  error_message: string | null;
  idempotency_key: string;
  created_at: string;
}

/** Client conversation — one per platform+external user */
export interface Conversation {
  id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  external_user_id: string;
  external_user_name: string | null;
  external_user_handle: string | null;
  status: 'active' | 'archived' | 'blocked';
  assigned_to: string | null;
  unread_count: number;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Incoming message — client messaged us */
export interface IncomingMessage {
  id: string;
  conversation_id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  external_message_id: string | null;
  sender_type: 'client' | 'system';
  message_type: 'text' | 'image' | 'video' | 'file';
  content: string | null;
  media_url: string | null;
  received_at: string;
  is_read: boolean;
  ai_suggested_reply: string | null;
  ai_suggested_at: string | null;
}

/** Outgoing reply — we messaged the client */
export interface OutgoingReply {
  id: string;
  conversation_id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  external_message_id: string | null;
  content: string;
  message_type: 'text' | 'image' | 'video' | 'file';
  ai_assisted: boolean;
  sent_by: string;
  sent_at: string;
  status: 'sent' | 'failed' | 'rate_limited';
  error_message: string | null;
}
