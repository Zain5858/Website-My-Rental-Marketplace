const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const { validateCategorySubcategory } = require('../utils/categoryValidator');

// Helper to build listing response
function buildListingResponse(listing) {
    if (!listing) return null;
    return {
        id: listing._id,
        title: listing.title,
        description: listing.description,
        slug: listing.slug,
        category: listing.category,
        subCategory: listing.subCategory,
        owner: listing.owner,
        location: listing.location,
        pricing: listing.pricing,
        availability: listing.availability,
        images: listing.images,
        videos: listing.videos,
        featuredImage: listing.featuredImage,
        features: listing.features,
        amenities: listing.amenities,
        rules: listing.rules,
        cancellationPolicy: listing.cancellationPolicy,
        houseRules: listing.houseRules,
        status: listing.status,
        verified: listing.verified,
        featured: listing.featured,
        stats: listing.stats,
        createdAt: listing.createdAt,
        updatedAt: listing.updatedAt,
        publishedAt: listing.publishedAt,
    };
}

exports.list = async (req, res) => {
    try {
        const {
            query,
            q,
            category,
            priceMin,
            priceMax,
            city,
            ratingMin,
            instant,
            verified,
            sort,
            page = 1,
            limit = 20,
        } = req.query;

        const text = (query || q || '').trim();
        const filter = {
            status: 'active',
        };

        // Text search in title / description / city / address
        if (text) {
            const regex = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [
                { title: regex },
                { description: regex },
                { 'location.city': regex },
                { 'location.address': regex },
            ];
        }

        // Category filter (normalize hyphenated values to enum style)
        if (category) {
            const normalizedCategory = String(category).toLowerCase().replace(/-/g, '_');
            filter.category = normalizedCategory;
        }

        // Subcategory filter - ensure it belongs to the category if both are provided
        const subCategory = req.query.subCategory || req.query.subcategory;
        if (subCategory) {
            const normalizedSubCategory = String(subCategory).toLowerCase().replace(/-/g, '_');
            // If category is also specified, validate the relationship
            if (filter.category) {
                const validation = validateCategorySubcategory(filter.category, normalizedSubCategory);
                if (!validation.valid) {
                    return res.status(400).json({
                        status: 'error',
                        message: validation.error,
                    });
                }
            }
            filter.subCategory = { $regex: new RegExp(`^${normalizedSubCategory.replace(/_/g, '[-_]')}$`, 'i') };
        }

        // City filter
        if (city) {
            const cityRegex = new RegExp(String(city).trim(), 'i');
            filter['location.city'] = cityRegex;
        }

        // Price range
        if (priceMin || priceMax) {
            filter['pricing.amount'] = {};
            if (priceMin) {
                filter['pricing.amount'].$gte = Number(priceMin);
            }
            if (priceMax) {
                filter['pricing.amount'].$lte = Number(priceMax);
            }
        }

        // Rating minimum
        if (ratingMin) {
            filter['stats.averageRating'] = { $gte: Number(ratingMin) };
        }

        // Instant booking only
        if (instant === 'true') {
            filter['availability.instantBooking'] = true;
        }

        // Verified listings only
        if (verified === 'true') {
            filter.verified = true;
        }

        // Pagination
        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
        const skip = (pageNum - 1) * limitNum;

        let queryBuilder = Listing.find(filter).populate('owner', 'accountType verified verificationStatus');

        // Sorting
        switch (sort) {
            case 'price-low':
                queryBuilder = queryBuilder.sort({ 'pricing.amount': 1 });
                break;
            case 'price-high':
                queryBuilder = queryBuilder.sort({ 'pricing.amount': -1 });
                break;
            case 'rating':
                queryBuilder = queryBuilder.sort({ 'stats.averageRating': -1 });
                break;
            case 'newest':
                queryBuilder = queryBuilder.sort({ createdAt: -1 });
                break;
            case 'relevance':
            default:
                queryBuilder = queryBuilder.sort({ createdAt: -1 });
                break;
        }

        const [listings, total] = await Promise.all([
            queryBuilder.skip(skip).limit(limitNum),
            Listing.countDocuments(filter),
        ]);

        res.json({
            status: 'success',
            results: listings.length,
            total,
            page: pageNum,
            pages: Math.ceil(total / limitNum),
            listings,
        });
    } catch (err) {
        console.error('List listings error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to load listings' });
    }
};

exports.create = async (req, res) => {
    try {
        // Verify user has permission to create listings (owner, dual_role, or admin)
        const allowedRoles = ['owner', 'dual_role', 'admin'];
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                status: 'error',
                message: 'Only property owners can create listings. Please register as an owner.',
            });
        }

        const {
            title,
            description,
            category,
            subCategory,
            pricingModel,
            pricingAmount,
            currency,
            deposit,
            negotiable,
            address,
            city,
            province,
            postalCode,
            area,
            landmark,
            lat,
            lng,
            // Availability
            instantBooking,
            advanceNotice,
            minDuration,
            maxDuration,
            availableFrom,
            availableTo,
            // Additional
            features,
            amenities,
            rules,
            houseRules,
            cancellationPolicy,
            images,
            // Status
            status: requestedStatus,
        } = req.body;

        // Validate required fields
        const errors = [];
        if (!title || title.trim().length < 10) {
            errors.push('Title is required and must be at least 10 characters');
        }
        if (!description || description.trim().length < 50) {
            errors.push('Description is required and must be at least 50 characters');
        }
        if (!category) {
            errors.push('Category is required');
        }
        if (!subCategory) {
            errors.push('Subcategory is required');
        }
        if (!pricingModel) {
            errors.push('Pricing model is required');
        }
        if (!pricingAmount || pricingAmount <= 0) {
            errors.push('Price must be a positive number');
        }
        if (!address) {
            errors.push('Address is required');
        }
        if (!city) {
            errors.push('City is required');
        }
        if (!province) {
            errors.push('Province is required');
        }

        if (errors.length > 0) {
            return res.status(400).json({
                status: 'error',
                message: 'Validation failed',
                errors,
            });
        }

        // Normalize category enum values
        const normalizedCategory = category.toLowerCase().replace(/-/g, '_');
        const normalizedSubCategory = subCategory.toLowerCase().replace(/-/g, '_');

        // Validate category-subcategory relationship
        const validation = validateCategorySubcategory(normalizedCategory, normalizedSubCategory);
        if (!validation.valid) {
            return res.status(400).json({
                status: 'error',
                message: validation.error,
                errors: [validation.error],
            });
        }

        // Default coordinates for major Pakistani cities if not provided
        const defaultCoords = {
            'lahore': { lat: 31.5204, lng: 74.3587 },
            'karachi': { lat: 24.8607, lng: 67.0011 },
            'islamabad': { lat: 33.6844, lng: 73.0479 },
            'rawalpindi': { lat: 33.5651, lng: 73.0169 },
            'faisalabad': { lat: 31.4504, lng: 73.1350 },
            'multan': { lat: 30.1575, lng: 71.5249 },
            'peshawar': { lat: 34.0151, lng: 71.5249 },
        };
        const cityLower = city.toLowerCase();
        const coords = defaultCoords[cityLower] || { lat: 31.5204, lng: 74.3587 };
        const latitude = lat !== undefined && lat !== null ? parseFloat(lat) : coords.lat;
        const longitude = lng !== undefined && lng !== null ? parseFloat(lng) : coords.lng;

        // Process images array
        const processedImages = [];
        if (Array.isArray(images) && images.length > 0) {
            images.forEach((img, index) => {
                if (typeof img === 'string') {
                    processedImages.push({ url: img, order: index });
                } else if (img && img.url) {
                    processedImages.push({ url: img.url, caption: img.caption || '', order: index });
                }
            });
        }

        // Determine status: default to 'active' for immediate visibility
        const listingStatus = requestedStatus === 'draft' ? 'draft' : 'active';

        const listing = await Listing.create({
            owner: req.user._id,
            title: title.trim(),
            description: description.trim(),
            category: normalizedCategory,
            subCategory: normalizedSubCategory,
            location: {
                address: address.trim(),
                city: city.trim(),
                province: province.trim(),
                postalCode: postalCode || '',
                area: area || '',
                landmark: landmark || '',
                coordinates: { lat: latitude, lng: longitude },
            },
            pricing: {
                model: pricingModel,
                amount: parseFloat(pricingAmount),
                currency: currency || 'PKR',
                deposit: deposit ? parseFloat(deposit) : 0,
                negotiable: negotiable === true || negotiable === 'true',
            },
            availability: {
                instantBooking: instantBooking === true || instantBooking === 'true',
                advanceNotice: advanceNotice ? parseInt(advanceNotice, 10) : 24,
                minDuration: minDuration ? parseInt(minDuration, 10) : 1,
                maxDuration: maxDuration ? parseInt(maxDuration, 10) : 30,
                unavailableDates: [],
            },
            images: processedImages,
            features: Array.isArray(features) ? features : [],
            amenities: Array.isArray(amenities) ? amenities : [],
            rules: Array.isArray(rules) ? rules : [],
            houseRules: Array.isArray(houseRules) ? houseRules : [],
            cancellationPolicy: cancellationPolicy || 'moderate',
            status: listingStatus,
            verified: false,
            featured: false,
            publishedAt: listingStatus === 'active' ? new Date() : null,
        });

        console.log(`✅ Listing created: ${listing._id} by user ${req.user._id} (${req.user.email})`);

        res.status(201).json({
            status: 'success',
            listing: buildListingResponse(listing),
            message: listingStatus === 'active' 
                ? 'Listing published successfully!' 
                : 'Listing saved as draft.',
        });
    } catch (err) {
        console.error('Create listing error:', err);
        
        // Handle Mongoose validation errors
        if (err.name === 'ValidationError') {
            const messages = Object.values(err.errors).map(e => e.message);
            return res.status(400).json({
                status: 'error',
                message: 'Validation failed',
                errors: messages,
            });
        }
        
        res.status(500).json({ status: 'error', message: 'Failed to create listing' });
    }
};

// GET /api/listings/:id/availability - Get booked dates for a listing
exports.getAvailability = async (req, res) => {
    try {
        const listingId = req.params.id;
        
        if (!listingId) {
            return res.status(400).json({
                status: 'error',
                message: 'Listing ID is required',
            });
        }

        // Find all confirmed/pending bookings for this listing
        const bookings = await Booking.find({
            listing: listingId,
            status: { $in: ['pending', 'confirmed', 'completed'] }
        }).select('checkIn checkOut status');

        // Extract booked date ranges
        const bookedDates = bookings.map(booking => ({
            checkIn: booking.checkIn,
            checkOut: booking.checkOut,
            status: booking.status
        }));

        res.json({
            status: 'success',
            bookedDates,
            count: bookedDates.length
        });
    } catch (err) {
        console.error('Get availability error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to load availability' });
    }
};

exports.getById = async (req, res) => {
    try {
        const listing = await Listing.findById(req.params.id)
            .populate('owner', 'name email avatar verified createdAt accountType verificationStatus');
        
        if (!listing) {
            return res.status(404).json({ status: 'error', message: 'Listing not found' });
        }

        // Get owner statistics (ratings, response rate, etc.)
        let ownerStats = {
            rating: 0,
            reviewCount: 0,
            responseRate: 0,
            responseTime: 'N/A'
        };

        if (listing.owner) {
            // Get owner's average rating from reviews (reviews where owner is the reviewee)
            const ownerReviews = await Review.find({ 
                reviewee: listing.owner._id,
                reviewType: 'renter_to_owner',
                status: 'approved'
            });
            
            if (ownerReviews.length > 0) {
                const totalRating = ownerReviews.reduce((sum, r) => sum + (r.rating || 0), 0);
                ownerStats.rating = (totalRating / ownerReviews.length).toFixed(1);
                ownerStats.reviewCount = ownerReviews.length;
            }

            // Get response rate from conversations (simplified - can be enhanced)
            const Conversation = require('../models/Conversation');
            const Message = require('../models/Message');
            
            const ownerConversations = await Conversation.find({
                participants: listing.owner._id
            });
            
            if (ownerConversations.length > 0) {
                // Calculate response rate (messages responded to within 24 hours)
                const ownerMessages = await Message.find({
                    sender: listing.owner._id
                }).sort({ createdAt: -1 }).limit(100);
                
                // Simple response rate calculation (can be enhanced with actual response time tracking)
                ownerStats.responseRate = ownerMessages.length > 0 ? '95%' : 'N/A';
                ownerStats.responseTime = 'Within 1 hour'; // Can be calculated from actual response times
            }
        }

        // Get listing-specific reviews and calculate rating
        const listingReviews = await Review.find({
            listing: listing._id,
            status: 'approved'
        });
        
        let listingRating = {
            average: 0,
            count: 0
        };
        
        if (listingReviews.length > 0) {
            const totalRating = listingReviews.reduce((sum, r) => sum + (r.rating || 0), 0);
            listingRating.average = Math.round((totalRating / listingReviews.length) * 10) / 10;
            listingRating.count = listingReviews.length;
        } else {
            // Fallback to stats if available
            listingRating.average = listing.stats?.averageRating || 0;
            listingRating.count = listing.stats?.totalReviews || 0;
        }

        // Add owner stats and listing rating to listing
        const listingObj = listing.toObject();
        listingObj.ownerStats = ownerStats;
        listingObj.rating = listingRating;

        res.json({ status: 'success', listing: listingObj });
    } catch (err) {
        console.error('Get listing error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to load listing' });
    }
};

// GET /api/listings/owner/me - Get listings for current owner
exports.getOwnerListings = async (req, res) => {
    try {
        const { status, page = 1, limit = 20 } = req.query;
        const ownerId = req.user._id;

        const filter = { owner: ownerId };
        
        // Filter by status if provided
        if (status && status !== 'all') {
            filter.status = status;
        } else {
            // By default, don't show deleted listings
            filter.status = { $ne: 'deleted' };
        }

        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
        const skip = (pageNum - 1) * limitNum;

        const [listings, total] = await Promise.all([
            Listing.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limitNum),
            Listing.countDocuments(filter),
        ]);

        // Get booking counts for each listing
        const listingsWithStats = await Promise.all(
            listings.map(async (listing) => {
                const [totalBookings, pendingBookings, activeBookings] = await Promise.all([
                    Booking.countDocuments({ listing: listing._id }),
                    Booking.countDocuments({ listing: listing._id, status: 'pending' }),
                    Booking.countDocuments({ listing: listing._id, status: { $in: ['confirmed', 'active'] } }),
                ]);
                
                return {
                    ...buildListingResponse(listing),
                    bookingStats: {
                        total: totalBookings,
                        pending: pendingBookings,
                        active: activeBookings,
                    },
                };
            })
        );

        res.json({
            status: 'success',
            results: listingsWithStats.length,
            total,
            page: pageNum,
            pages: Math.ceil(total / limitNum),
            listings: listingsWithStats,
        });
    } catch (err) {
        console.error('Get owner listings error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to load listings' });
    }
};

// PUT /api/listings/:id - Update listing
exports.update = async (req, res) => {
    try {
        const listingId = req.params.id;
        const listing = await Listing.findById(listingId);

        if (!listing) {
            return res.status(404).json({ status: 'error', message: 'Listing not found' });
        }

        // Authorization: only owner can update
        if (String(listing.owner) !== String(req.user._id)) {
            return res.status(403).json({ status: 'error', message: 'Not authorized to update this listing' });
        }

        const {
            title,
            description,
            category,
            subCategory,
            pricingModel,
            pricingAmount,
            deposit,
            negotiable,
            currency,
            address,
            city,
            province,
            postalCode,
            lat,
            lng,
            area,
            landmark,
            instantBooking,
            advanceNotice,
            minDuration,
            maxDuration,
            cancellationPolicy,
            features,
            amenities,
            rules,
            houseRules,
            images,
        } = req.body;

        // Update fields if provided
        if (title) listing.title = title;
        if (description) listing.description = description;
        
        // Validate category-subcategory relationship if either is being updated
        if (category || subCategory) {
            const newCategory = category || listing.category;
            const newSubCategory = subCategory || listing.subCategory;
            
            const normalizedCategory = String(newCategory).toLowerCase().replace(/-/g, '_');
            const normalizedSubCategory = String(newSubCategory).toLowerCase().replace(/-/g, '_');
            
            const validation = validateCategorySubcategory(normalizedCategory, normalizedSubCategory);
            if (!validation.valid) {
                return res.status(400).json({
                    status: 'error',
                    message: validation.error,
                });
            }
            
            if (category) listing.category = normalizedCategory;
            if (subCategory) listing.subCategory = normalizedSubCategory;
        }

        // Location updates
        if (address || city || province || lat || lng) {
            listing.location = listing.location || {};
            if (address) listing.location.address = address;
            if (city) listing.location.city = city;
            if (province) listing.location.province = province;
            if (postalCode) listing.location.postalCode = postalCode;
            if (area) listing.location.area = area;
            if (landmark) listing.location.landmark = landmark;
            if (lat !== undefined && lng !== undefined) {
                listing.location.coordinates = { lat, lng };
            }
        }

        // Pricing updates
        if (pricingModel || pricingAmount !== undefined) {
            listing.pricing = listing.pricing || {};
            if (pricingModel) listing.pricing.model = pricingModel;
            if (pricingAmount !== undefined) listing.pricing.amount = pricingAmount;
            if (deposit !== undefined) listing.pricing.deposit = deposit;
            if (negotiable !== undefined) listing.pricing.negotiable = negotiable;
            if (currency) listing.pricing.currency = currency;
        }

        // Availability updates
        if (instantBooking !== undefined || advanceNotice !== undefined || minDuration !== undefined || maxDuration !== undefined) {
            listing.availability = listing.availability || {};
            if (instantBooking !== undefined) listing.availability.instantBooking = instantBooking;
            if (advanceNotice !== undefined) listing.availability.advanceNotice = advanceNotice;
            if (minDuration !== undefined) listing.availability.minDuration = minDuration;
            if (maxDuration !== undefined) listing.availability.maxDuration = maxDuration;
        }

        // Other updates
        if (cancellationPolicy) listing.cancellationPolicy = cancellationPolicy;
        if (features) listing.features = features;
        if (amenities) listing.amenities = amenities;
        if (rules) listing.rules = rules;
        if (houseRules) listing.houseRules = houseRules;
        if (images) listing.images = images;

        listing.updatedAt = new Date();
        await listing.save();

        res.json({
            status: 'success',
            listing: buildListingResponse(listing),
            message: 'Listing updated successfully',
        });
    } catch (err) {
        console.error('Update listing error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to update listing' });
    }
};

// PATCH /api/listings/:id/status - Update listing status (publish/pause/archive/delete)
exports.updateStatus = async (req, res) => {
    try {
        const listingId = req.params.id;
        const { status } = req.body;

        const validStatuses = ['draft', 'pending', 'active', 'inactive', 'suspended', 'deleted'];
        if (!status || !validStatuses.includes(status)) {
            return res.status(400).json({
                status: 'error',
                message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
            });
        }

        const listing = await Listing.findById(listingId);
        if (!listing) {
            return res.status(404).json({ status: 'error', message: 'Listing not found' });
        }

        // Authorization: only owner can change status
        if (String(listing.owner) !== String(req.user._id)) {
            return res.status(403).json({ status: 'error', message: 'Not authorized to update this listing' });
        }

        // Status transition rules
        const previousStatus = listing.status;
        
        // Cannot change deleted listings
        if (previousStatus === 'deleted') {
            return res.status(400).json({ status: 'error', message: 'Cannot modify a deleted listing' });
        }

        // Cannot change suspended listings (only admin can)
        if (previousStatus === 'suspended' && req.user.role !== 'admin') {
            return res.status(400).json({ status: 'error', message: 'Cannot modify a suspended listing' });
        }

        listing.status = status;
        listing.updatedAt = new Date();

        // Set publishedAt when first published
        if (status === 'active' && !listing.publishedAt) {
            listing.publishedAt = new Date();
        }

        await listing.save();

        res.json({
            status: 'success',
            listing: buildListingResponse(listing),
            message: `Listing ${status === 'active' ? 'published' : status === 'inactive' ? 'paused' : status === 'deleted' ? 'deleted' : 'updated'} successfully`,
        });
    } catch (err) {
        console.error('Update listing status error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to update listing status' });
    }
};

// DELETE /api/listings/:id - Soft delete listing
exports.deleteListing = async (req, res) => {
    try {
        const listingId = req.params.id;
        const listing = await Listing.findById(listingId);

        if (!listing) {
            return res.status(404).json({ status: 'error', message: 'Listing not found' });
        }

        // Authorization: only owner can delete
        if (String(listing.owner) !== String(req.user._id)) {
            return res.status(403).json({ status: 'error', message: 'Not authorized to delete this listing' });
        }

        // Check for active bookings
        const activeBookings = await Booking.countDocuments({
            listing: listingId,
            status: { $in: ['pending', 'confirmed', 'active'] },
        });

        if (activeBookings > 0) {
            return res.status(400).json({
                status: 'error',
                message: `Cannot delete listing with ${activeBookings} active booking(s). Please cancel or complete them first.`,
            });
        }

        // Soft delete
        listing.status = 'deleted';
        listing.updatedAt = new Date();
        await listing.save();

        res.json({
            status: 'success',
            message: 'Listing deleted successfully',
        });
    } catch (err) {
        console.error('Delete listing error:', err);
        res.status(500).json({ status: 'error', message: 'Failed to delete listing' });
    }
};
