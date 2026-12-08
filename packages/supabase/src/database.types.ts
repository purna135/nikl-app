
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "app_settings": {
                  Row: {
                    "key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"after": Json | null,"before": Json | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: never
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"badges": {
                  Row: {
                    "created_at": string,"description": string | null,"icon": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string | null,"id": string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocks": {
                  Row: {
                    "blocked_user_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_user_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "blocked_user_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_user_id_fkey"
      columns: ["blocked_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_items": {
                  Row: {
                    "booking_id": string,"created_at": string,"id": string,"qty": number,"tier_id": string,"unit_price_paise": number
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"created_at"?: string,"id"?: string,"qty": number,"tier_id": string,"unit_price_paise": number
                  }
                  Update: {
                    "booking_id"?: string,"created_at"?: string,"id"?: string,"qty"?: number,"tier_id"?: string,"unit_price_paise"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_items_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_items_tier_id_fkey"
      columns: ["tier_id"]
isOneToOne: false
      referencedRelation: "ticket_tiers"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"confirmed_at": string | null,"created_at": string,"discount_paise": number,"fee_paise": number,"going_solo": boolean,"hold_expires_at": string | null,"id": string,"idempotency_key": string,"occurrence_id": string,"pay_token": string | null,"promo_code_id": string | null,"reminded_day_at": string | null,"reminded_soon_at": string | null,"squad_id": string | null,"status": Database["public"]['Enums']["booking_status"],"subtotal_paise": number,"total_paise": number,"updated_at": string,"user_id": string,"women_only_declared": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"discount_paise"?: number,"fee_paise"?: number,"going_solo"?: boolean,"hold_expires_at"?: string | null,"id"?: string,"idempotency_key": string,"occurrence_id": string,"pay_token"?: string | null,"promo_code_id"?: string | null,"reminded_day_at"?: string | null,"reminded_soon_at"?: string | null,"squad_id"?: string | null,"status"?: Database["public"]['Enums']["booking_status"],"subtotal_paise"?: number,"total_paise"?: number,"updated_at"?: string,"user_id": string,"women_only_declared"?: boolean
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"discount_paise"?: number,"fee_paise"?: number,"going_solo"?: boolean,"hold_expires_at"?: string | null,"id"?: string,"idempotency_key"?: string,"occurrence_id"?: string,"pay_token"?: string | null,"promo_code_id"?: string | null,"reminded_day_at"?: string | null,"reminded_soon_at"?: string | null,"squad_id"?: string | null,"status"?: Database["public"]['Enums']["booking_status"],"subtotal_paise"?: number,"total_paise"?: number,"updated_at"?: string,"user_id"?: string,"women_only_declared"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_occurrence_id_fkey"
      columns: ["occurrence_id"]
isOneToOne: false
      referencedRelation: "event_occurrences"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_promo_code_id_fkey"
      columns: ["promo_code_id"]
isOneToOne: false
      referencedRelation: "promo_codes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"club_members": {
                  Row: {
                    "club_id": string,"created_at": string,"role": Database["public"]['Enums']["club_role"],"status": Database["public"]['Enums']["club_member_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "club_id": string,"created_at"?: string,"role"?: Database["public"]['Enums']["club_role"],"status"?: Database["public"]['Enums']["club_member_status"],"user_id": string
                  }
                  Update: {
                    "club_id"?: string,"created_at"?: string,"role"?: Database["public"]['Enums']["club_role"],"status"?: Database["public"]['Enums']["club_member_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_members_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "club_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"club_messages": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"occurrence_id": string,"recipients": number,"sent_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"occurrence_id": string,"recipients"?: number,"sent_by"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"occurrence_id"?: string,"recipients"?: number,"sent_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_messages_occurrence_id_fkey"
      columns: ["occurrence_id"]
isOneToOne: false
      referencedRelation: "event_occurrences"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "club_messages_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"club_payout_settings": {
                  Row: {
                    "bank_last4": string | null,"club_id": string,"created_at": string,"razorpay_account_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_last4"?: string | null,"club_id": string,"created_at"?: string,"razorpay_account_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "bank_last4"?: string | null,"club_id"?: string,"created_at"?: string,"razorpay_account_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_payout_settings_club_id_fkey"
      columns: ["club_id"]
isOneToOne: true
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"clubs": {
                  Row: {
                    "area": string | null,"bio": string | null,"category": string,"cover_url": string | null,"created_at": string,"created_by": string | null,"handle": string,"id": string,"kind": string | null,"kyc_status": Database["public"]['Enums']["kyc_status"],"location": unknown,"logo_url": string | null,"name": string,"rating_avg": number | null,"rating_count": number,"review_note": string | null,"review_status": Database["public"]['Enums']["club_review_status"],"reviewed_at": string | null,"reviewed_by": string | null,"updated_at": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "area"?: string | null,"bio"?: string | null,"category": string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"handle": string,"id"?: string,"kind"?: string | null,"kyc_status"?: Database["public"]['Enums']["kyc_status"],"location"?: unknown,"logo_url"?: string | null,"name": string,"rating_avg"?: number | null,"rating_count"?: number,"review_note"?: string | null,"review_status"?: Database["public"]['Enums']["club_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"updated_at"?: string,"verified"?: boolean
                  }
                  Update: {
                    "area"?: string | null,"bio"?: string | null,"category"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"handle"?: string,"id"?: string,"kind"?: string | null,"kyc_status"?: Database["public"]['Enums']["kyc_status"],"location"?: unknown,"logo_url"?: string | null,"name"?: string,"rating_avg"?: number | null,"rating_count"?: number,"review_note"?: string | null,"review_status"?: Database["public"]['Enums']["club_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"updated_at"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "clubs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clubs_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "body": string,"created_at": string,"event_id": string | null,"id": string,"moderation_status": Database["public"]['Enums']["moderation_status"],"moment_id": string | null,"parent_id": string | null,"post_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"moment_id"?: string | null,"parent_id"?: string | null,"post_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"event_id"?: string | null,"id"?: string,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"moment_id"?: string | null,"parent_id"?: string | null,"post_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_moment_id_fkey"
      columns: ["moment_id"]
isOneToOne: false
      referencedRelation: "moments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_likes": {
                  Row: {
                    "created_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_likes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_occurrences": {
                  Row: {
                    "capacity": number | null,"created_at": string,"ends_at": string | null,"event_id": string,"id": string,"seats_taken": number,"starts_at": string,"status": Database["public"]['Enums']["occurrence_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity"?: number | null,"created_at"?: string,"ends_at"?: string | null,"event_id": string,"id"?: string,"seats_taken"?: number,"starts_at": string,"status"?: Database["public"]['Enums']["occurrence_status"],"updated_at"?: string
                  }
                  Update: {
                    "capacity"?: number | null,"created_at"?: string,"ends_at"?: string | null,"event_id"?: string,"id"?: string,"seats_taken"?: number,"starts_at"?: string,"status"?: Database["public"]['Enums']["occurrence_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_occurrences_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_views": {
                  Row: {
                    "day": string,"event_id": string,"source": string,"viewer": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day"?: string,"event_id": string,"source": string,"viewer": string
                  }
                  Update: {
                    "day"?: string,"event_id"?: string,"source"?: string,"viewer"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_views_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "age_limit": number | null,"category": string,"club_id": string,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"poster_url": string | null,"published_at": string | null,"recurrence_rule": string | null,"refund_policy": string | null,"slug": string,"status": Database["public"]['Enums']["event_status"],"tags": (string)[],"title": string,"updated_at": string,"venue_id": string | null,"visibility": Database["public"]['Enums']["visibility"],"women_only": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "age_limit"?: number | null,"category": string,"club_id": string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"poster_url"?: string | null,"published_at"?: string | null,"recurrence_rule"?: string | null,"refund_policy"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["event_status"],"tags"?: (string)[],"title": string,"updated_at"?: string,"venue_id"?: string | null,"visibility"?: Database["public"]['Enums']["visibility"],"women_only"?: boolean
                  }
                  Update: {
                    "age_limit"?: number | null,"category"?: string,"club_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"poster_url"?: string | null,"published_at"?: string | null,"recurrence_rule"?: string | null,"refund_policy"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["event_status"],"tags"?: (string)[],"title"?: string,"updated_at"?: string,"venue_id"?: string | null,"visibility"?: Database["public"]['Enums']["visibility"],"women_only"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"featured_events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string,"note": string | null,"until": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id": string,"note"?: string | null,"until": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string,"note"?: string | null,"until"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "featured_events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "featured_events_event_id_fkey"
      columns: ["event_id"]
isOneToOne: true
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"follows": {
                  Row: {
                    "created_at": string,"follower_id": string,"target_id": string,"target_type": Database["public"]['Enums']["follow_target"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"follower_id": string,"target_id": string,"target_type": Database["public"]['Enums']["follow_target"]
                  }
                  Update: {
                    "created_at"?: string,"follower_id"?: string,"target_id"?: string,"target_type"?: Database["public"]['Enums']["follow_target"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"likes": {
                  Row: {
                    "created_at": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "likes_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"moment_likes": {
                  Row: {
                    "created_at": string,"moment_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"moment_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"moment_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moment_likes_moment_id_fkey"
      columns: ["moment_id"]
isOneToOne: false
      referencedRelation: "moments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moment_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"moments": {
                  Row: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"caption": string | null,"created_at": string,"created_by": string | null,"duration_seconds": number | null,"event_id": string | null,"id": string,"moderation_status": Database["public"]['Enums']["moderation_status"],"playback_url": string | null,"provider": string,"ready_at": string | null,"status": string,"thumbnail_url": string | null,"video_id": string | null,"moment_visible": boolean | null
                  }
                  ComputedFields: "moment_visible"
                  Insert: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"caption"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_seconds"?: number | null,"event_id"?: string | null,"id"?: string,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"playback_url"?: string | null,"provider"?: string,"ready_at"?: string | null,"status"?: string,"thumbnail_url"?: string | null,"video_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"author_type"?: Database["public"]['Enums']["author_type"],"caption"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_seconds"?: number | null,"event_id"?: string | null,"id"?: string,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"playback_url"?: string | null,"provider"?: string,"ready_at"?: string | null,"status"?: string,"thumbnail_url"?: string | null,"video_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "moments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moments_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"actor_type": Database["public"]['Enums']["author_type"] | null,"created_at": string,"data": NonNullable<Json>,"id": string,"push_after": string | null,"push_attempts": number,"push_claimed_at": string | null,"push_error": string | null,"push_sent_at": string | null,"read_at": string | null,"target_id": string | null,"target_type": string | null,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["author_type"] | null,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"push_after"?: string | null,"push_attempts"?: number,"push_claimed_at"?: string | null,"push_error"?: string | null,"push_sent_at"?: string | null,"read_at"?: string | null,"target_id"?: string | null,"target_type"?: string | null,"type": string,"user_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["author_type"] | null,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: string,"push_after"?: string | null,"push_attempts"?: number,"push_claimed_at"?: string | null,"push_error"?: string | null,"push_sent_at"?: string | null,"read_at"?: string | null,"target_id"?: string | null,"target_type"?: string | null,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_events": {
                  Row: {
                    "event_id": string,"event_type": string,"received_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"event_type": string,"received_at"?: string
                  }
                  Update: {
                    "event_id"?: string,"event_type"?: string,"received_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"booking_id": string,"created_at": string,"id": string,"method": string | null,"provider": string,"provider_order_id": string | null,"provider_payment_id": string | null,"raw_webhook": Json | null,"status": Database["public"]['Enums']["payment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"booking_id": string,"created_at"?: string,"id"?: string,"method"?: string | null,"provider"?: string,"provider_order_id"?: string | null,"provider_payment_id"?: string | null,"raw_webhook"?: Json | null,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"booking_id"?: string,"created_at"?: string,"id"?: string,"method"?: string | null,"provider"?: string,"provider_order_id"?: string | null,"provider_payment_id"?: string | null,"raw_webhook"?: Json | null,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"payouts": {
                  Row: {
                    "amount_paise": number,"club_id": string,"created_at": string,"id": string,"on_hold_until": string | null,"provider_transfer_id": string | null,"status": Database["public"]['Enums']["payout_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"club_id": string,"created_at"?: string,"id"?: string,"on_hold_until"?: string | null,"provider_transfer_id"?: string | null,"status"?: Database["public"]['Enums']["payout_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"club_id"?: string,"created_at"?: string,"id"?: string,"on_hold_until"?: string | null,"provider_transfer_id"?: string | null,"status"?: Database["public"]['Enums']["payout_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payouts_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_media": {
                  Row: {
                    "blurhash": string | null,"created_at": string,"height": number | null,"id": string,"moderation_labels": Json | null,"position": number,"post_id": string,"url": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "blurhash"?: string | null,"created_at"?: string,"height"?: number | null,"id"?: string,"moderation_labels"?: Json | null,"position"?: number,"post_id": string,"url": string,"width"?: number | null
                  }
                  Update: {
                    "blurhash"?: string | null,"created_at"?: string,"height"?: number | null,"id"?: string,"moderation_labels"?: Json | null,"position"?: number,"post_id"?: string,"url"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_media_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    }
                  ]
                },"post_tags": {
                  Row: {
                    "accepted": boolean,"created_at": string,"post_id": string,"tagged_user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted"?: boolean,"created_at"?: string,"post_id": string,"tagged_user_id": string
                  }
                  Update: {
                    "accepted"?: boolean,"created_at"?: string,"post_id"?: string,"tagged_user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_tags_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_tags_tagged_user_id_fkey"
      columns: ["tagged_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"poster_ai_usage": {
                  Row: {
                    "calls": number,"day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"day": string,"user_id": string
                  }
                  Update: {
                    "calls"?: number,"day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poster_ai_usage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"caption": string | null,"club_id": string | null,"created_at": string,"created_by": string | null,"event_id": string | null,"id": string,"kind": Database["public"]['Enums']["post_kind"],"moderation_note": string | null,"moderation_status": Database["public"]['Enums']["moderation_status"],"updated_at": string,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"caption"?: string | null,"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["post_kind"],"moderation_note"?: string | null,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"updated_at"?: string,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "author_id"?: string,"author_type"?: Database["public"]['Enums']["author_type"],"caption"?: string | null,"club_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["post_kind"],"moderation_note"?: string | null,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"updated_at"?: string,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "area": string | null,"avatar_url": string | null,"bio": string | null,"created_at": string,"id": string,"interests": (string)[],"is_private": boolean,"name": string | null,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"id": string,"interests"?: (string)[],"is_private"?: boolean,"name"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "area"?: string | null,"avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"id"?: string,"interests"?: (string)[],"is_private"?: boolean,"name"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles_private": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"discoverable": boolean,"dob_year": number | null,"id": string,"notification_prefs": NonNullable<Json>,"phone": string | null,"profile_pending": Json | null,"profile_pending_at": string | null,"share_going": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"discoverable"?: boolean,"dob_year"?: number | null,"id": string,"notification_prefs"?: NonNullable<Json>,"phone"?: string | null,"profile_pending"?: Json | null,"profile_pending_at"?: string | null,"share_going"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"discoverable"?: boolean,"dob_year"?: number | null,"id"?: string,"notification_prefs"?: NonNullable<Json>,"phone"?: string | null,"profile_pending"?: Json | null,"profile_pending_at"?: string | null,"share_going"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_private_id_fkey"
      columns: ["id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"promo_codes": {
                  Row: {
                    "active": boolean,"amount_off_paise": number | null,"club_id": string,"code": string,"created_at": string,"created_by": string | null,"event_id": string | null,"id": string,"max_uses": number | null,"percent_off": number | null,"updated_at": string,"used": number,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"amount_off_paise"?: number | null,"club_id": string,"code": string,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"max_uses"?: number | null,"percent_off"?: number | null,"updated_at"?: string,"used"?: number,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"amount_off_paise"?: number | null,"club_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"max_uses"?: number | null,"percent_off"?: number | null,"updated_at"?: string,"used"?: number,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "promo_codes_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "promo_codes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "promo_codes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"platform": string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"refunds": {
                  Row: {
                    "amount_paise": number,"attempts": number,"created_at": string,"id": string,"last_error": string | null,"payment_id": string,"processed_at": string | null,"provider_refund_id": string | null,"reason": string | null,"requested_by": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["refund_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"payment_id": string,"processed_at"?: string | null,"provider_refund_id"?: string | null,"reason"?: string | null,"requested_by"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["refund_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"payment_id"?: string,"processed_at"?: string | null,"provider_refund_id"?: string | null,"reason"?: string | null,"requested_by"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["refund_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "action": string | null,"created_at": string,"details": string | null,"id": string,"reason": string,"reporter_id": string,"reviewed_by": string | null,"status": Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action"?: string | null,"created_at"?: string,"details"?: string | null,"id"?: string,"reason": string,"reporter_id"?: string,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"],"updated_at"?: string
                  }
                  Update: {
                    "action"?: string | null,"created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id"?: string,"target_type"?: Database["public"]['Enums']["report_target"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saves": {
                  Row: {
                    "created_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saves_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saves_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"stories": {
                  Row: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"created_at": string,"created_by": string | null,"event_id": string | null,"expires_at": string,"id": string,"kind": Database["public"]['Enums']["story_kind"],"media_url": string | null,"moderation_note": string | null,"moderation_status": Database["public"]['Enums']["moderation_status"],"template": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"author_type": Database["public"]['Enums']["author_type"],"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"expires_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["story_kind"],"media_url"?: string | null,"moderation_note"?: string | null,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"template"?: Json | null
                  }
                  Update: {
                    "author_id"?: string,"author_type"?: Database["public"]['Enums']["author_type"],"created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"expires_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["story_kind"],"media_url"?: string | null,"moderation_note"?: string | null,"moderation_status"?: Database["public"]['Enums']["moderation_status"],"template"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stories_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stories_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"story_views": {
                  Row: {
                    "story_id": string,"user_id": string,"viewed_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "story_id": string,"user_id": string,"viewed_at"?: string
                  }
                  Update: {
                    "story_id"?: string,"user_id"?: string,"viewed_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "story_views_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "story_views_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_tiers": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"occurrence_id": string,"position": number,"price_paise": number,"quantity": number | null,"sale_ends_at": string | null,"sale_starts_at": string | null,"seats_per_ticket": number,"sold": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"occurrence_id": string,"position"?: number,"price_paise": number,"quantity"?: number | null,"sale_ends_at"?: string | null,"sale_starts_at"?: string | null,"seats_per_ticket"?: number,"sold"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"occurrence_id"?: string,"position"?: number,"price_paise"?: number,"quantity"?: number | null,"sale_ends_at"?: string | null,"sale_starts_at"?: string | null,"seats_per_ticket"?: number,"sold"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_tiers_occurrence_id_fkey"
      columns: ["occurrence_id"]
isOneToOne: false
      referencedRelation: "event_occurrences"
      referencedColumns: ["id"]
    }
                  ]
                },"tickets": {
                  Row: {
                    "admits": number,"booking_id": string,"checked_in_at": string | null,"checked_in_by": string | null,"checked_in_device": string | null,"code": string,"created_at": string,"id": string,"occurrence_id": string,"qr_token": string | null,"status": Database["public"]['Enums']["ticket_status"],"tier_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admits"?: number,"booking_id": string,"checked_in_at"?: string | null,"checked_in_by"?: string | null,"checked_in_device"?: string | null,"code": string,"created_at"?: string,"id"?: string,"occurrence_id": string,"qr_token"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"tier_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "admits"?: number,"booking_id"?: string,"checked_in_at"?: string | null,"checked_in_by"?: string | null,"checked_in_device"?: string | null,"code"?: string,"created_at"?: string,"id"?: string,"occurrence_id"?: string,"qr_token"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"tier_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tickets_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_checked_in_by_fkey"
      columns: ["checked_in_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_occurrence_id_fkey"
      columns: ["occurrence_id"]
isOneToOne: false
      referencedRelation: "event_occurrences"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_tier_id_fkey"
      columns: ["tier_id"]
isOneToOne: false
      referencedRelation: "ticket_tiers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_badges": {
                  Row: {
                    "badge_id": string,"earned_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "badge_id": string,"earned_at"?: string,"user_id": string
                  }
                  Update: {
                    "badge_id"?: string,"earned_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_badges_badge_id_fkey"
      columns: ["badge_id"]
isOneToOne: false
      referencedRelation: "badges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_badges_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"venues": {
                  Row: {
                    "address": string | null,"area": string | null,"created_at": string,"google_place_id": string | null,"id": string,"lat": number | null,"lng": number | null,"location": unknown,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"area"?: string | null,"created_at"?: string,"google_place_id"?: string | null,"id"?: string,"lat"?: never,"lng"?: never,"location"?: unknown,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"area"?: string | null,"created_at"?: string,"google_place_id"?: string | null,"id"?: string,"lat"?: never,"lng"?: never,"location"?: unknown,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"waitlist": {
                  Row: {
                    "created_at": string,"id": string,"notified_at": string | null,"occurrence_id": string,"position": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"notified_at"?: string | null,"occurrence_id": string,"position": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"notified_at"?: string | null,"occurrence_id"?: string,"position"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "waitlist_occurrence_id_fkey"
      columns: ["occurrence_id"]
isOneToOne: false
      referencedRelation: "event_occurrences"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "waitlist_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_club_member":
{ Args: { "p_club_id": string,"p_username": string }; Returns: string
                           },
"add_comment":
{ Args: { "p_body": string,"p_event_id"?: string,"p_moment_id": string,"p_parent_id"?: string,"p_post_id": string }; Returns: string
                           },
"add_event_dates":
{ Args: { "p_capacity"?: number,"p_ends_at"?: string,"p_event_id": string,"p_repeat_weeks"?: number,"p_starts_at": string }; Returns: number
                           },
"admin_featured":
{ Args: Record<PropertyKey, never>; Returns: {
              "club_name": string,"event_id": string,"live": boolean,"note": string,"slug": string,"title": string,"until": string
            }[]
                           },
"admin_refunds":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount_paise": number,"attempts": number,"booking_id": string,"created_at": string,"event_title": string,"guest_username": string,"last_error": string,"processed_at": string,"provider": string,"provider_refund_id": string,"reason": string,"refund_id": string,"sent_at": string,"status": string
            }[]
                           },
"are_friends":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"auto_stories":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"award_badges":
{ Args: { "p_user_id": string }; Returns: number
                           },
"blocked_with_me":
{ Args: { "other": string }; Returns: boolean
                           },
"booking_fee_paise":
{ Args: { "p_amount": number }; Returns: number
                           },
"booking_for_payment":
{ Args: { "p_token": string }; Returns: {
              "area": string,"booking_id": string,"category": string,"discount_paise": number,"event_slug": string,"event_title": string,"fee_paise": number,"hold_expires_at": string,"items": Json,"poster_url": string,"starts_at": string,"status": string,"subtotal_paise": number,"ticket_count": number,"total_paise": number,"venue_name": string
            }[]
                           },
"bump_poster_ai_usage":
{ Args: { "p_limit": number,"p_user_id": string }; Returns: boolean
                           },
"can_edit_post":
{ Args: { "p": string }; Returns: boolean
                           },
"can_manage_event":
{ Args: { "ev": string }; Returns: boolean
                           },
"can_manage_occurrence":
{ Args: { "occ": string }; Returns: boolean
                           },
"can_see_post":
{ Args: { "p_post_id": string }; Returns: boolean
                           },
"can_staff_occurrence":
{ Args: { "occ": string }; Returns: boolean
                           },
"cancel_hold":
{ Args: { "p_booking_id": string }; Returns: undefined
                           },
"cancel_rsvp":
{ Args: { "p_booking_id": string }; Returns: undefined
                           },
"check_in":
{ Args: { "p_code": string,"p_device"?: string,"p_occurrence_id": string,"p_scanned_at"?: string }; Returns: {
              "admits": number,"checked_in_at": string,"checked_in_by_name": string,"guest_name": string,"other_starts_at": string,"result": string,"ticket_code": string,"ticket_id": string,"tier_name": string
            }[]
                           },
"city_passport":
{ Args: { "p_username": string }; Returns: {
              "badges": Json,"categories": (string)[],"clubs": number,"events": number
            }[]
                           },
"claim_payment_event":
{ Args: { "p_event_id": string,"p_event_type": string }; Returns: boolean
                           },
"claim_pushes":
{ Args: { "p_limit"?: number }; Returns: {
              "badge": number,"body": string,"notification_id": string,"path": string,"title": string,"tokens": (string)[]
            }[]
                           },
"claim_refunds":
{ Args: { "p_limit"?: number }; Returns: {
              "amount_paise": number,"provider": string,"provider_payment_id": string,"refund_id": string
            }[]
                           },
"cleanup_old":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"club_directory":
{ Args: { "p_category"?: string,"p_limit"?: number,"p_offset"?: number,"p_query"?: string }; Returns: {
              "area": string,"bio": string,"category": string,"club_id": string,"followers": number,"following": boolean,"handle": string,"kind": string,"logo_url": string,"name": string,"upcoming_events": number,"verified": boolean
            }[]
                           },
"club_insights":
{ Args: { "p_club_id": string }; Returns: Json
                           },
"club_is_live":
{ Args: { "club": string }; Returns: boolean
                           },
"club_moments":
{ Args: { "p_handle": string }; Returns: {
              "author_id": string,"author_type": string,"caption": string,"created_at": string,"moderation_status": string,"moment_id": string,"playback_url": string,"status": string,"thumbnail_url": string
            }[]
                           },
"club_money":
{ Args: { "p_club_id": string }; Returns: {
              "bookings": number,"checked_in": number,"ends_at": string,"event_id": string,"event_title": string,"fees_paise": number,"occurrence_id": string,"occurrence_status": string,"payout_after": string,"payout_state": string,"refunded_paise": number,"sales_paise": number,"starts_at": string,"tickets": number
            }[]
                           },
"comment_counts":
{ Args: { "p_post_ids": (string)[] }; Returns: {
              "comments": number,"post_id": string
            }[]
                           },
"comments_for":
{ Args: { "p_event_id"?: string,"p_moment_id": string,"p_post_id": string }; Returns: {
              "avatar_url": string,"body": string,"can_delete": boolean,"comment_id": string,"created_at": string,"hidden": boolean,"mine": boolean,"name": string,"parent_id": string,"user_id": string,"username": string
            }[]
                           },
"complete_profile":
{ Args: { "p_area": string,"p_dob_year": number,"p_interests": (string)[],"p_name": string,"p_username": string }; Returns: undefined
                           },
"confirm_booking":
{ Args: { "p_booking_id": string }; Returns: undefined
                           },
"create_club":
{ Args: { "p_area"?: string,"p_bio"?: string,"p_category": string,"p_handle": string,"p_kind"?: string,"p_name": string }; Returns: string
                           },
"create_club_post":
{ Args: { "p_caption"?: string,"p_club_id": string,"p_event_id"?: string,"p_media_paths"?: (string)[] }; Returns: string
                           },
"create_club_story":
{ Args: { "p_club_id": string,"p_event_id"?: string,"p_media_path"?: string }; Returns: string
                           },
"create_event":
{ Args: { "p_capacity"?: number,"p_category": string,"p_club_id": string,"p_description"?: string,"p_ends_at"?: string,"p_poster_url"?: string,"p_publish"?: boolean,"p_repeat_weeks"?: number,"p_starts_at": string,"p_tags"?: (string)[],"p_tiers"?: Json,"p_title": string,"p_venue_address"?: string,"p_venue_area"?: string,"p_venue_id"?: string,"p_venue_lat"?: number,"p_venue_lng"?: number,"p_venue_name"?: string }; Returns: string
                           },
"create_user_post":
{ Args: { "p_caption"?: string,"p_event_id"?: string,"p_media_paths": (string)[],"p_visibility"?: string }; Returns: string
                           },
"create_user_story":
{ Args: { "p_event_id": string,"p_media_path"?: string,"p_note"?: string }; Returns: string
                           },
"date_messages":
{ Args: { "p_occurrence_id": string }; Returns: {
              "body": string,"created_at": string,"id": string,"recipients": number,"sent_by_name": string
            }[]
                           },
"delete_comment":
{ Args: { "p_comment_id": string }; Returns: undefined
                           },
"delete_moment":
{ Args: { "p_moment_id": string }; Returns: string
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"duplicate_event":
{ Args: { "p_event_id": string }; Returns: string
                           },
"event_engagement":
{ Args: { "p_event_ids": (string)[] }; Returns: {
              "comments": number,"event_id": string,"liked": boolean,"likes": number
            }[]
                           },
"event_open_for_comments":
{ Args: { "p_event_id": string }; Returns: boolean
                           },
"event_stats":
{ Args: { "p_event_id": string }; Returns: {
              "app_views": number,"bookings": number,"checked_in": number,"saves": number,"tickets": number,"views": number,"views_7d": number,"web_views": number
            }[]
                           },
"event_visible":
{ Args: { "ev": string }; Returns: boolean
                           },
"expire_holds":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"explore_events":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "area": string,"category": string,"club_handle": string,"club_id": string,"club_logo_url": string,"club_name": string,"club_verified": boolean,"ends_at": string,"event_id": string,"going": number,"is_free": boolean,"lat": number,"lng": number,"min_price_paise": number,"more_dates": number,"occurrence_id": string,"poster_url": string,"slug": string,"spots_left": number,"starts_at": string,"tags": (string)[],"title": string,"venue_name": string
            }[]
                           },
"feature_event":
{ Args: { "p_days": number,"p_event_id": string,"p_note"?: string }; Returns: undefined
                           },
"featured_event_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"follower_count":
{ Args: { "p_target_id": string,"p_target_type": Database["public"]['Enums']["follow_target"] }; Returns: number
                           },
"follower_list":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_target_id": string,"p_target_type": Database["public"]['Enums']["follow_target"] }; Returns: {
              "avatar_url": string,"followed_at": string,"i_follow": boolean,"is_me": boolean,"name": string,"user_id": string,"username": string
            }[]
                           },
"following_count":
{ Args: { "p_user_id": string }; Returns: number
                           },
"following_list":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_user_id": string }; Returns: {
              "avatar_url": string,"category": string,"followed_at": string,"handle": string,"i_follow": boolean,"is_me": boolean,"name": string,"target_id": string,"target_type": string
            }[]
                           },
"free_spots":
{ Args: { "p_occurrence_id": string }; Returns: number
                           },
"friends_going":
{ Args: { "p_event_id": string }; Returns: {
              "avatar_url": string,"name": string,"total": number,"user_id": string,"username": string
            }[]
                           },
"guest_list":
{ Args: { "p_occurrence_id": string }; Returns: {
              "admits": number,"booked_at": string,"booking_id": string,"booking_status": string,"checked_in_at": string,"checked_in_by_name": string,"guest_id": string,"guest_name": string,"guest_username": string,"ticket_code": string,"ticket_id": string,"ticket_status": string,"tier_name": string,"total_paise": number
            }[]
                           },
"hold_booking":
{ Args: { "p_idempotency_key"?: string,"p_items": Json,"p_occurrence_id": string,"p_promo_code"?: string,"p_women_only_ok"?: boolean }; Returns: {
              "booking_id": string,"discount_paise": number,"fee_paise": number,"hold_expires_at": string,"pay_token": string,"status": string,"subtotal_paise": number,"total_paise": number
            }[]
                           },
"home_feed":
{ Args: { "p_limit"?: number }; Returns: {
              "area": string,"author_type": string,"caption": string,"club_category": string,"club_handle": string,"club_id": string,"club_logo_url": string,"club_name": string,"club_verified": boolean,"created_at": string,"event_category": string,"event_id": string,"event_slug": string,"event_title": string,"following": boolean,"is_free": boolean,"kind": string,"like_count": number,"liked": boolean,"media_path": string,"min_price_paise": number,"mine": boolean,"post_id": string,"poster_url": string,"saved": boolean,"starts_at": string,"suggested": boolean,"under_review": boolean,"user_avatar_url": string,"user_id": string,"user_name": string,"user_username": string,"venue_name": string
            }[]
                           },
"i_follow":
{ Args: { "target": string }; Returns: boolean
                           },
"is_blocked_between":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"is_club_admin":
{ Args: { "club": string }; Returns: boolean
                           },
"is_club_owner":
{ Args: { "club": string }; Returns: boolean
                           },
"is_club_staff":
{ Args: { "club": string }; Returns: boolean
                           },
"is_follower":
{ Args: { "follower": string,"target_user": string }; Returns: boolean
                           },
"is_my_friend":
{ Args: { "other": string }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_valid_category":
{ Args: { "c": string }; Returns: boolean
                           },
"ist_when":
{ Args: { "t": string }; Returns: string
                           },
"join_waitlist":
{ Args: { "p_occurrence_id": string }; Returns: number
                           },
"kick_push":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"leave_waitlist":
{ Args: { "p_occurrence_id": string }; Returns: undefined
                           },
"like_count":
{ Args: { "p_post_id": string }; Returns: number
                           },
"mark_activity_read":
{ Args: { "p_ids"?: (string)[] }; Returns: undefined
                           },
"mark_stories_seen":
{ Args: { "p_story_ids": (string)[] }; Returns: undefined
                           },
"moderate_content":
{ Args: { "p_decision": Database["public"]['Enums']["moderation_status"],"p_note"?: string,"p_target_id": string,"p_target_type": string }; Returns: (string)[]
                           },
"moderate_profile":
{ Args: { "p_decision": string,"p_note"?: string,"p_user_id": string }; Returns: string
                           },
"moderation_default":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["moderation_status"]
                           },
"moderation_queue":
{ Args: Record<PropertyKey, never>; Returns: {
              "author_handle": string,"author_id": string,"author_name": string,"author_type": string,"caption": string,"created_at": string,"event_title": string,"media_paths": (string)[],"reasons": (string)[],"report_count": number,"status": string,"target_id": string,"target_type": string
            }[]
                           },
"moment_video":
{ Args: { "p_duration"?: number,"p_moment_id": string,"p_playback_url"?: string,"p_status": string,"p_thumbnail_url"?: string,"p_video_id": string }; Returns: undefined
                           },
"moment_visible":
{ Args: { "m": Omit<Database["public"]['Tables']["moments"]['Row'], Database["public"]['Tables']["moments"]['ComputedFields']> }; Returns: boolean
                           },
"moments_feed":
{ Args: { "p_before"?: string,"p_item_id"?: string,"p_limit"?: number }; Returns: {
              "area": string,"author_avatar_url": string,"author_handle": string,"author_id": string,"author_name": string,"author_type": string,"author_verified": boolean,"caption": string,"comment_count": number,"created_at": string,"duration_seconds": number,"event_id": string,"event_slug": string,"event_title": string,"following": boolean,"is_free": boolean,"item_id": string,"kind": string,"like_count": number,"liked": boolean,"media_paths": (string)[],"min_price_paise": number,"mine": boolean,"playback_url": string,"poster_url": string,"starts_at": string,"thumbnail_url": string
            }[]
                           },
"my_activity":
{ Args: { "p_before"?: string,"p_limit"?: number }; Returns: {
              "actor_avatar": string,"actor_category": string,"actor_handle": string,"actor_id": string,"actor_name": string,"actor_type": string,"body": string,"created_at": string,"i_follow_actor": boolean,"id": string,"image_url": string,"is_read": boolean,"path": string,"title": string,"type": string
            }[]
                           },
"my_bookings":
{ Args: Record<PropertyKey, never>; Returns: {
              "area": string,"booking_id": string,"cancel_reason": string,"category": string,"club_name": string,"created_at": string,"ends_at": string,"event_id": string,"event_slug": string,"event_title": string,"hold_expires_at": string,"items": Json,"occurrence_id": string,"occurrence_status": string,"pay_token": string,"poster_url": string,"refund_paise": number,"refund_status": string,"starts_at": string,"status": string,"tickets": Json,"total_paise": number,"venue_name": string
            }[]
                           },
"my_checkin_dates":
{ Args: Record<PropertyKey, never>; Returns: {
              "checked_in_count": number,"club_id": string,"club_name": string,"ends_at": string,"event_id": string,"event_title": string,"occurrence_id": string,"role": string,"starts_at": string,"ticket_count": number,"venue_name": string
            }[]
                           },
"my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_followed_clubs":
{ Args: Record<PropertyKey, never>; Returns: {
              "club_id": string,"handle": string
            }[]
                           },
"my_moments":
{ Args: Record<PropertyKey, never>; Returns: {
              "author_id": string,"author_type": string,"caption": string,"created_at": string,"moderation_status": string,"moment_id": string,"playback_url": string,"status": string,"thumbnail_url": string
            }[]
                           },
"my_notification_settings":
{ Args: Record<PropertyKey, never>; Returns: {
              "discoverable": boolean,"prefs": Json,"share_going": boolean
            }[]
                           },
"my_waitlist":
{ Args: Record<PropertyKey, never>; Returns: {
              "category": string,"club_name": string,"event_slug": string,"event_title": string,"free": number,"my_position": number,"occurrence_id": string,"offered_at": string,"poster_url": string,"starts_at": string
            }[]
                           },
"notification_text":
{ Args: { "p_actor_id": string,"p_actor_type": Database["public"]['Enums']["author_type"],"p_data": Json,"p_target_id": string,"p_target_type": string,"p_type": string }; Returns: {
              "body": string,"path": string,"title": string
            }[]
                           },
"occurrence_visible":
{ Args: { "occ": string }; Returns: boolean
                           },
"offer_waitlist":
{ Args: { "p_occurrence_id": string }; Returns: number
                           },
"offer_waitlists":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"open_order_for":
{ Args: { "p_token": string }; Returns: string
                           },
"open_reports":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"details": string,"reason": string,"report_id": string,"reporter": string,"target_id": string,"target_label": string,"target_type": string
            }[]
                           },
"payment_captured":
{ Args: { "p_amount": number,"p_method": string,"p_order_id": string,"p_payment_id": string,"p_raw"?: Json }; Returns: string
                           },
"payment_failed":
{ Args: { "p_order_id": string,"p_payment_id": string,"p_raw"?: Json }; Returns: string
                           },
"pending_profiles":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"bio": string,"name": string,"new_avatar": string,"new_bio": string,"since": string,"user_id": string,"username": string
            }[]
                           },
"person_moments":
{ Args: { "p_username": string }; Returns: {
              "author_id": string,"author_type": string,"caption": string,"created_at": string,"moderation_status": string,"moment_id": string,"playback_url": string,"status": string,"thumbnail_url": string
            }[]
                           },
"price_selection":
{ Args: { "p_items": Json,"p_occurrence_id": string,"p_promo_code": string,"p_user_id": string }; Returns: {
              "discount_paise": number,"fee_paise": number,"promo_code_id": string,"seats": number,"subtotal_paise": number,"tickets": number,"total_paise": number
            }[]
                           },
"push_result":
{ Args: { "p_dead_tokens"?: (string)[],"p_error"?: string,"p_notification_id": string,"p_ok": boolean }; Returns: undefined
                           },
"quote_booking":
{ Args: { "p_items": Json,"p_occurrence_id": string,"p_promo_code"?: string }; Returns: {
              "discount_paise": number,"fee_paise": number,"subtotal_paise": number,"total_paise": number
            }[]
                           },
"rate_limit":
{ Args: { "p_kind": string }; Returns: {
              "max_count": number,"per": string
            }[]
                           },
"record_event_view":
{ Args: { "p_event_id": string,"p_source": string,"p_viewer": string }; Returns: undefined
                           },
"refund_booking":
{ Args: { "p_booking_id": string,"p_reason"?: string }; Returns: string
                           },
"refund_result":
{ Args: { "p_error"?: string,"p_provider_payment_id"?: string,"p_provider_refund_id": string,"p_refund_id": string,"p_status": string }; Returns: string
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"release_booking":
{ Args: { "p_booking_id": string,"p_status": Database["public"]['Enums']["booking_status"] }; Returns: undefined
                           },
"remove_club_member":
{ Args: { "p_club_id": string,"p_user_id": string }; Returns: undefined
                           },
"report_content":
{ Args: { "p_details"?: string,"p_reason": string,"p_target_id": string,"p_target_type": Database["public"]['Enums']["report_target"] }; Returns: undefined
                           },
"resolve_report":
{ Args: { "p_note"?: string,"p_report_id": string,"p_status": Database["public"]['Enums']["report_status"] }; Returns: undefined
                           },
"retry_refund":
{ Args: { "p_refund_id": string }; Returns: string
                           },
"review_club":
{ Args: { "p_club_id": string,"p_decision": Database["public"]['Enums']["club_review_status"],"p_note"?: string }; Returns: {
              "area": string | null,
"bio": string | null,
"category": string,
"cover_url": string | null,
"created_at": string,
"created_by": string | null,
"handle": string,
"id": string,
"kind": string | null,
"kyc_status": Database["public"]['Enums']["kyc_status"],
"location": unknown,
"logo_url": string | null,
"name": string,
"rating_avg": number | null,
"rating_count": number,
"review_note": string | null,
"review_status": Database["public"]['Enums']["club_review_status"],
"reviewed_at": string | null,
"reviewed_by": string | null,
"updated_at": string,
"verified": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "clubs"
        isOneToOne: true
        isSetofReturn: false
      } },
"run_scheduled":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"rupees":
{ Args: { "p": number }; Returns: string
                           },
"search_people":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "area": string,"avatar_url": string,"follows_me": boolean,"i_follow": boolean,"mutuals": number,"name": string,"user_id": string,"username": string
            }[]
                           },
"send_date_message":
{ Args: { "p_body": string,"p_occurrence_id": string }; Returns: number
                           },
"send_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_block":
{ Args: { "p_on": boolean,"p_user_id": string }; Returns: undefined
                           },
"set_event_like":
{ Args: { "p_event_id": string,"p_on": boolean }; Returns: undefined
                           },
"set_event_pin":
{ Args: { "p_event_id": string,"p_lat"?: number,"p_lng"?: number }; Returns: undefined
                           },
"set_follow_club":
{ Args: { "p_club_id": string,"p_on": boolean }; Returns: undefined
                           },
"set_follow_user":
{ Args: { "p_on": boolean,"p_user_id": string }; Returns: undefined
                           },
"set_like":
{ Args: { "p_on": boolean,"p_post_id": string }; Returns: undefined
                           },
"set_moderation_mode":
{ Args: { "p_mode": string }; Returns: undefined
                           },
"set_moment_like":
{ Args: { "p_moment_id": string,"p_on": boolean }; Returns: undefined
                           },
"set_notification_settings":
{ Args: { "p_discoverable"?: boolean,"p_prefs": Json,"p_share_going"?: boolean }; Returns: undefined
                           },
"set_profile_photo":
{ Args: { "p_path": string }; Returns: string
                           },
"set_save":
{ Args: { "p_event_id": string,"p_on": boolean }; Returns: undefined
                           },
"start_moment":
{ Args: { "p_caption"?: string,"p_club_id"?: string,"p_event_id"?: string }; Returns: string
                           },
"start_payment":
{ Args: { "p_order_id": string,"p_provider": string,"p_token": string }; Returns: {
              "amount_paise": number,"booking_id": string
            }[]
                           },
"story_feed":
{ Args: Record<PropertyKey, never>; Returns: {
              "area": string,"author_avatar_url": string,"author_category": string,"author_handle": string,"author_id": string,"author_name": string,"author_type": string,"author_verified": boolean,"created_at": string,"event_category": string,"event_id": string,"event_slug": string,"event_title": string,"expires_at": string,"following": boolean,"is_free": boolean,"kind": string,"media_path": string,"min_price_paise": number,"mine": boolean,"poster_url": string,"seen": boolean,"starts_at": string,"story_id": string,"template": Json,"under_review": boolean
            }[]
                           },
"suggested_clubs":
{ Args: { "p_limit"?: number }; Returns: {
              "area": string,"category": string,"club_id": string,"followers": number,"handle": string,"kind": string,"logo_url": string,"name": string,"verified": boolean
            }[]
                           },
"suggested_people":
{ Args: { "p_limit"?: number }; Returns: {
              "area": string,"avatar_url": string,"follows_me": boolean,"name": string,"reason": string,"user_id": string,"username": string
            }[]
                           },
"tags_ok":
{ Args: { "p_tags": (string)[] }; Returns: boolean
                           },
"ticket_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"undo_check_in":
{ Args: { "p_ticket_id": string }; Returns: undefined
                           },
"unfeature_event":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"unread_activity_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"unregister_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"update_event_date":
{ Args: { "p_capacity"?: number,"p_ends_at"?: string,"p_occurrence_id": string,"p_starts_at": string,"p_tiers"?: Json }; Returns: undefined
                           },
"update_profile":
{ Args: { "p_area": string,"p_bio": string,"p_interests": (string)[],"p_name": string,"p_username": string }; Returns: string
                           },
"user_profile":
{ Args: { "p_username": string }; Returns: {
              "area": string,"avatar_url": string,"bio": string,"blocked_by_me": boolean,"followers": number,"following": number,"follows_me": boolean,"i_follow": boolean,"interests": (string)[],"is_me": boolean,"name": string,"user_id": string,"username": string
            }[]
                           },
"valid_media_path":
{ Args: { "owner": string,"path": string }; Returns: boolean
                           },
"void_booking":
{ Args: { "p_booking_id": string,"p_reason": string }; Returns: string
                           },
"waitlist_for_date":
{ Args: { "p_occurrence_id": string }; Returns: {
              "joined_at": string,"name": string,"offered_at": string,"place": number,"user_id": string,"username": string
            }[]
                           },
"waitlist_status":
{ Args: { "p_occurrence_id": string }; Returns: {
              "free": number,"my_position": number,"offered_at": string,"waiting": number
            }[]
                           }
          }
          Enums: {
            "author_type": "club"|"user","booking_status": "held"|"payment_pending"|"failed"|"paid"|"confirmed"|"expired"|"late_paid"|"cancel_requested"|"refunded"|"checked_in"|"cancelled","club_member_status": "invited"|"active"|"removed","club_review_status": "pending"|"approved"|"rejected"|"suspended","club_role": "owner"|"admin"|"checkin","event_status": "draft"|"published"|"cancelled"|"ended","follow_target": "club"|"user","kyc_status": "not_started"|"pending"|"verified"|"rejected","moderation_status": "pending"|"approved"|"rejected"|"flagged","occurrence_status": "scheduled"|"cancelled"|"ended","payment_status": "created"|"authorized"|"captured"|"failed"|"refunded"|"partially_refunded","payout_status": "pending"|"on_hold"|"processed"|"reversed"|"failed","post_kind": "photo"|"event"|"going","refund_status": "pending"|"processed"|"failed","report_status": "open"|"reviewing"|"actioned"|"dismissed","report_target": "post"|"story"|"user"|"club"|"event"|"comment"|"moment","story_kind": "event_auto"|"custom"|"your_plan","ticket_status": "valid"|"used"|"void","visibility": "public"|"friends"|"unlisted"|"private"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "author_type": ["club", "user"],"booking_status": ["held", "payment_pending", "failed", "paid", "confirmed", "expired", "late_paid", "cancel_requested", "refunded", "checked_in", "cancelled"],"club_member_status": ["invited", "active", "removed"],"club_review_status": ["pending", "approved", "rejected", "suspended"],"club_role": ["owner", "admin", "checkin"],"event_status": ["draft", "published", "cancelled", "ended"],"follow_target": ["club", "user"],"kyc_status": ["not_started", "pending", "verified", "rejected"],"moderation_status": ["pending", "approved", "rejected", "flagged"],"occurrence_status": ["scheduled", "cancelled", "ended"],"payment_status": ["created", "authorized", "captured", "failed", "refunded", "partially_refunded"],"payout_status": ["pending", "on_hold", "processed", "reversed", "failed"],"post_kind": ["photo", "event", "going"],"refund_status": ["pending", "processed", "failed"],"report_status": ["open", "reviewing", "actioned", "dismissed"],"report_target": ["post", "story", "user", "club", "event", "comment", "moment"],"story_kind": ["event_auto", "custom", "your_plan"],"ticket_status": ["valid", "used", "void"],"visibility": ["public", "friends", "unlisted", "private"]
          }
        }
} as const
