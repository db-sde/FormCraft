<?php
/**
 * The block on the page: the same embed as the shortcode and the widget.
 *
 * @package Haikuform
 *
 * @var array $attributes The block's attributes.
 */

defined( 'ABSPATH' ) || exit;

$haikuform_html = haikuform_render_embed( Haikuform_Block::args( $attributes ) );
if ( '' !== $haikuform_html ) {
	printf(
		'<div %1$s>%2$s</div>',
		get_block_wrapper_attributes(), // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped by WordPress.
		$haikuform_html // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built from escaped parts in haikuform_render_embed().
	);
}
