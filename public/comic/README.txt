序幕使用八张 16:9 漫画，按 comic_panel_1 至 comic_panel_8 播放。
在 Craft 的项目资源库中更换对应图片。configs/assets.json 保存默认地址，
unified_data_control_config.json 保存面板取值，构建时会应用这些取值。
字幕与顺序见 src/ui/comicPanels.ts，播放节奏见 src/ui/comicTimeline.ts。
