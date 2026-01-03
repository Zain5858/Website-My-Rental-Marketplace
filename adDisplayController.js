const AdDisplayService = require('../services/adDisplayService');
const User = require('../models/User');

// Get ads for page
exports.getAdsForPage = async (req, res) => {
    try {
        const { page } = req.query || {};
        const userId = req.user?._id || null;
        
        const adDisplayService = new AdDisplayService();
        
        if (!userId) {
            // Guest users: show ads
            const Ad = require('../models/Ad');
            const ads = await Ad.find({ 
                status: 'active',
                $or: [
                    { targetAccountTypes: { $in: ['all'] } },
                    { targetAccountTypes: { $exists: false } }
                ]
            }).limit(2);
            
            return res.json({
                status: 'success',
                data: { 
                    ads: ads.map(ad => ({
                        _id: ad._id,
                        title: ad.title,
                        image: ad.image,
                        link: ad.link,
                        content: ad.content
                    })),
                    shouldDisplay: true,
                    accountType: 'guest'
                }
            });
        }
        
        const shouldDisplay = await adDisplayService.shouldDisplayAds(userId);
        const ads = shouldDisplay 
            ? await adDisplayService.getAdsForUser(userId, page || 'home')
            : [];
        
        const user = await User.findById(userId).select('accountType');
        
        res.json({
            status: 'success',
            data: {
                ads: ads.map(ad => ({
                    _id: ad._id,
                    title: ad.title,
                    image: ad.image,
                    link: ad.link,
                    content: ad.content
                })),
                shouldDisplay,
                accountType: user?.accountType || 'free'
            }
        });
    } catch (error) {
        console.error('Error getting ads:', error);
        res.status(500).json({
            status: 'error',
            message: error.message || 'Failed to get ads'
        });
    }
};

// Check ad display status
exports.checkAdDisplayStatus = async (req, res) => {
    try {
        const userId = req.user._id;
        const adDisplayService = new AdDisplayService();
        
        const shouldDisplay = await adDisplayService.shouldDisplayAds(userId);
        const user = await User.findById(userId).select('accountType adDisplaySettings');
        
        res.json({
            status: 'success',
            data: {
                shouldDisplay,
                accountType: user?.accountType || 'free',
                adsEnabled: user?.adDisplaySettings?.adsEnabled !== false
            }
        });
    } catch (error) {
        console.error('Error checking ad display status:', error);
        res.status(500).json({
            status: 'error',
            message: error.message || 'Failed to check ad display status'
        });
    }
};

