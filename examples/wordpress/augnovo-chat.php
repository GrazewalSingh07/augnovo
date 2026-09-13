<?php
/**
 * Plugin Name: Augnovo Chat Widget
 * Description: Embeds your Augnovo AI chatbot on every page.
 * Version:     1.0.0
 *
 * HOW TO INSTALL:
 *   1. Upload this file to /wp-content/plugins/augnovo-chat/augnovo-chat.php
 *   2. Activate the plugin in WordPress Admin → Plugins
 *   3. Fill in YOUR_BOT_SLUG and YOUR_API_KEY below
 *
 * OR paste just the two add_action / add_filter blocks into your theme's functions.php
 */

if ( ! defined( 'ABSPATH' ) ) exit;

// ── Config — replace these ────────────────────────────────────────────────────
define( 'AUGNOVO_LOADER_URL', 'https://YOUR-BOT-SLUG.chat.augnovo.com/loader.js' );
define( 'AUGNOVO_API_KEY',    'YOUR_API_KEY' );
define( 'AUGNOVO_POSITION',   'bottom-right' ); // bottom-right | bottom-left | top-right | top-left
define( 'AUGNOVO_COLOR',      '' );             // e.g. '#6366f1' — leave blank to use dashboard setting
// ─────────────────────────────────────────────────────────────────────────────

add_action( 'wp_enqueue_scripts', function () {
    // Load in footer (last arg = true) so it doesn't block page render.
    // null version prevents WordPress appending ?ver= cache-busters.
    wp_enqueue_script( 'augnovo-chat', AUGNOVO_LOADER_URL, array(), null, true );
} );

add_filter( 'script_loader_tag', function ( $tag, $handle ) {
    if ( 'augnovo-chat' !== $handle ) {
        return $tag;
    }

    // Build the extra attributes string
    $attrs  = ' id="augnovo-loader"';
    $attrs .= ' data-key="' . esc_attr( AUGNOVO_API_KEY ) . '"';
    if ( AUGNOVO_POSITION ) {
        $attrs .= ' data-position="' . esc_attr( AUGNOVO_POSITION ) . '"';
    }
    if ( AUGNOVO_COLOR ) {
        $attrs .= ' data-color="' . esc_attr( AUGNOVO_COLOR ) . '"';
    }

    // Inject attributes right after the opening <script tag
    return str_replace( '<script ', '<script' . $attrs . ' ', $tag );
}, 10, 2 );
