<?php
/**
 * The "Haikuform form" Elementor widget.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The widget.
 */
class Haikuform_Elementor_Widget extends \Elementor\Widget_Base {

	/**
	 * The widget's id.
	 *
	 * @return string
	 */
	public function get_name() {
		return 'haikuform';
	}

	/**
	 * The widget's name in Elementor.
	 *
	 * @return string
	 */
	public function get_title() {
		return __( 'Haikuform form', 'haikuform' );
	}

	/**
	 * The widget's icon.
	 *
	 * @return string
	 */
	public function get_icon() {
		return 'eicon-form-horizontal';
	}

	/**
	 * Where it's listed.
	 *
	 * @return string[]
	 */
	public function get_categories() {
		return array( 'general' );
	}

	/**
	 * Search words.
	 *
	 * @return string[]
	 */
	public function get_keywords() {
		return array( 'form', 'haikuform', 'survey', 'quote', 'lead' );
	}

	/**
	 * The options: Content (form, type, trigger, hidden fields) and Style
	 * (the button's colour).
	 */
	protected function register_controls() {
		$defaults = haikuform_defaults();

		$this->start_controls_section(
			'haikuform_content',
			array(
				'label' => __( 'Form', 'haikuform' ),
				'tab'   => \Elementor\Controls_Manager::TAB_CONTENT,
			)
		);

		$choices = $this->form_choices();
		if ( $choices ) {
			$this->add_control(
				'form_pick',
				array(
					'label'   => __( 'Form', 'haikuform' ),
					'type'    => \Elementor\Controls_Manager::SELECT,
					'options' => array( '' => __( 'Paste a link instead', 'haikuform' ) ) + $choices,
					'default' => '',
				)
			);
		}
		$this->add_control(
			'form',
			array(
				'label'       => __( 'Form link', 'haikuform' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'placeholder' => haikuform_app_origin() . '/f/…',
				'label_block' => true,
				'condition'   => $choices ? array( 'form_pick' => '' ) : array(),
			)
		);
		$this->add_control(
			'type',
			array(
				'label'   => __( 'Embed type', 'haikuform' ),
				'type'    => \Elementor\Controls_Manager::SELECT,
				'options' => haikuform_embed_type_labels(),
				'default' => $defaults['type'],
			)
		);
		$this->add_control(
			'height',
			array(
				'label'       => __( 'Height', 'haikuform' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'default'     => 'auto',
				'description' => __( '"auto" grows with the form, or a height such as 600px.', 'haikuform' ),
				'condition'   => array( 'type' => 'inline' ),
			)
		);
		$this->add_control(
			'button_text',
			array(
				'label'     => __( 'Button text', 'haikuform' ),
				'type'      => \Elementor\Controls_Manager::TEXT,
				'default'   => $defaults['button_text'],
				'condition' => array( 'type!' => 'inline' ),
			)
		);
		$this->add_control(
			'trigger',
			array(
				'label'     => __( 'Opens', 'haikuform' ),
				'type'      => \Elementor\Controls_Manager::SELECT,
				'options'   => array(
					'click'  => __( 'When the button is clicked', 'haikuform' ),
					'load'   => __( 'When the page loads', 'haikuform' ),
					'delay'  => __( 'After a delay', 'haikuform' ),
					'scroll' => __( 'When they scroll down', 'haikuform' ),
					'exit'   => __( 'When they\'re about to leave', 'haikuform' ),
				),
				'default'   => 'click',
				'condition' => array( 'type' => array( 'popup', 'slider', 'full_page' ) ),
			)
		);
		$this->add_control(
			'delay',
			array(
				'label'     => __( 'Seconds', 'haikuform' ),
				'type'      => \Elementor\Controls_Manager::NUMBER,
				'min'       => 1,
				'max'       => 120,
				'default'   => 5,
				'condition' => array(
					'type'    => array( 'popup', 'slider', 'full_page' ),
					'trigger' => 'delay',
				),
			)
		);
		$this->add_control(
			'scroll',
			array(
				'label'     => __( 'Percent down the page', 'haikuform' ),
				'type'      => \Elementor\Controls_Manager::NUMBER,
				'min'       => 1,
				'max'       => 100,
				'default'   => 50,
				'condition' => array(
					'type'    => array( 'popup', 'slider', 'full_page' ),
					'trigger' => 'scroll',
				),
			)
		);
		$this->add_control(
			'exit_mobile',
			array(
				'label'     => __( 'On phones', 'haikuform' ),
				'type'      => \Elementor\Controls_Manager::SELECT,
				'options'   => haikuform_exit_mobile_labels(),
				'default'   => '',
				'condition' => array(
					'type'    => array( 'popup', 'slider', 'full_page' ),
					'trigger' => 'exit',
				),
			)
		);
		$this->add_control(
			'cap',
			array(
				'label'       => __( 'How often', 'haikuform' ),
				'type'        => \Elementor\Controls_Manager::SELECT,
				'options'     => haikuform_exit_cap_labels(),
				'default'     => '',
				'description' => __( 'The wait, page rules and consent are set on the form in Haikuform, under Share → Embed.', 'haikuform' ),
				'condition'   => array(
					'type'    => array( 'popup', 'slider', 'full_page' ),
					'trigger' => 'exit',
				),
			)
		);
		$this->add_control(
			'theme',
			array(
				'label'       => __( 'Link theme (optional)', 'haikuform' ),
				'type'        => \Elementor\Controls_Manager::TEXT,
				'description' => __( 'A link theme\'s id from Haikuform.', 'haikuform' ),
			)
		);
		$this->add_control(
			'page_details',
			array(
				'label'        => __( 'Send page details to the form', 'haikuform' ),
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => $defaults['page_details'] ? 'yes' : '',
				'description'  => __( 'Page URL, page title and UTM values, to the form\'s hidden fields of the same name.', 'haikuform' ),
			)
		);
		$this->add_control(
			'user_details',
			array(
				'label'        => __( 'Also send the logged-in visitor\'s name and email', 'haikuform' ),
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'return_value' => 'yes',
				'default'      => $defaults['user_details'] ? 'yes' : '',
				'description'  => __( 'Personal data: to the hidden fields name and email.', 'haikuform' ),
			)
		);
		$this->end_controls_section();

		$this->start_controls_section(
			'haikuform_style',
			array(
				'label'     => __( 'Button', 'haikuform' ),
				'tab'       => \Elementor\Controls_Manager::TAB_STYLE,
				'condition' => array( 'type!' => 'inline' ),
			)
		);
		$this->add_control(
			'button_color',
			array(
				'label' => __( 'Button colour', 'haikuform' ),
				'type'  => \Elementor\Controls_Manager::COLOR,
			)
		);
		$this->end_controls_section();
	}

	/**
	 * The workspace's forms, link => name, when a key is saved.
	 *
	 * @return array<string,string>
	 */
	private function form_choices() {
		if ( ! Haikuform_Api::connected() ) {
			return array();
		}
		$forms = Haikuform_Api::forms();
		if ( is_wp_error( $forms ) ) {
			return array();
		}
		$choices = array();
		foreach ( $forms as $form ) {
			$choices[ $form['url'] ] = $form['name'];
		}
		return $choices;
	}

	/**
	 * The widget on the page. In Elementor's editor, a still preview: the
	 * editor redraws widgets without running page scripts.
	 */
	protected function render() {
		$s    = $this->get_settings_for_display();
		$form = ! empty( $s['form_pick'] ) ? $s['form_pick'] : ( isset( $s['form'] ) ? $s['form'] : '' );
		$args = array(
			'form'         => $form,
			'type'         => isset( $s['type'] ) ? $s['type'] : 'inline',
			'height'       => isset( $s['height'] ) ? $s['height'] : 'auto',
			'button_text'  => isset( $s['button_text'] ) ? $s['button_text'] : '',
			'button_color' => isset( $s['button_color'] ) ? $s['button_color'] : '',
			'trigger'      => isset( $s['trigger'] ) ? $s['trigger'] : 'click',
			'delay'        => isset( $s['delay'] ) ? (int) $s['delay'] : 5,
			'scroll'       => isset( $s['scroll'] ) ? (int) $s['scroll'] : 50,
			'exit_mobile'  => isset( $s['exit_mobile'] ) ? $s['exit_mobile'] : '',
			'cap'          => isset( $s['cap'] ) ? $s['cap'] : '',
			'theme'        => isset( $s['theme'] ) ? $s['theme'] : '',
			'page_details' => isset( $s['page_details'] ) && 'yes' === $s['page_details'],
			'user_details' => isset( $s['user_details'] ) && 'yes' === $s['user_details'],
		);
		if ( \Elementor\Plugin::$instance->editor->is_edit_mode() ) {
			echo $this->editor_preview( $args ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped in editor_preview().
			return;
		}
		echo haikuform_render_embed( $args ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built from escaped parts.
	}

	/**
	 * The still preview in Elementor's editor: the form itself (counting
	 * no view) for inline, the launcher otherwise.
	 *
	 * @param array $args The embed's arguments.
	 * @return string HTML.
	 */
	private function editor_preview( $args ) {
		$form = haikuform_parse_form( $args['form'] );
		if ( is_wp_error( $form ) ) {
			return '<p style="padding:12px;border:1px dashed #c3c4c7;">' . esc_html( '' === trim( (string) $args['form'] ) ? __( 'Choose a Haikuform form in the widget\'s settings.', 'haikuform' ) : $form->get_error_message() ) . '</p>';
		}
		if ( 'inline' === $args['type'] ) {
			$height = preg_match( '/^(\d{3,4})(px)?$/', (string) $args['height'], $m ) ? min( max( (int) $m[1], 200 ), 4000 ) : 600;
			return '<iframe src="' . esc_url( $form['url'] . '?embed=1&preview=1' ) . '" title="' . esc_attr__( 'Form preview', 'haikuform' ) . '" style="width:100%;height:' . (int) $height . 'px;border:0;border-radius:12px;pointer-events:none" tabindex="-1"></iframe>';
		}
		$color = sanitize_hex_color( (string) $args['button_color'] );
		$label = '' !== trim( (string) $args['button_text'] ) ? $args['button_text'] : __( 'Open form', 'haikuform' );
		return '<span style="display:inline-block;padding:12px 20px;border-radius:8px;color:#fff;font:600 15px system-ui,sans-serif;background:' . esc_attr( $color ? $color : '#1f1f1f' ) . '">' . esc_html( $label ) . '</span>';
	}
}
